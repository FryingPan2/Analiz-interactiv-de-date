import { Router } from 'express';
import { z } from 'zod';
import { QueryTypes } from 'sequelize';

import { sequelize } from '../db.js';
import { Dataset, DataRecord } from '../models/index.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import {
  DATASET_STATUSES,
  allowedTransitions,
  canDelete,
  canLoadRecords,
  canTransition,
  withDatasetLock,
} from '../services/datasetLifecycle.js';

// Dataset lifecycle: create, load records, change state, delete.
// Reading datasets stays in datasets.js. Every route here except GET needs
// the admin role.
const router = Router();

const createSchema = z.strictObject({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(2000).optional(),
  source: z.string().trim().min(1).max(255).default('manual'),
});

const recordSchema = z.strictObject({
  timestamp: z.iso.datetime({ offset: true }),
  category: z.string().trim().min(1).max(60),
  region: z.string().trim().min(1).max(80),
  value: z.number().finite().min(0),
  metadata: z
    .record(z.string().max(40), z.union([z.string().max(200), z.number(), z.boolean()]))
    .refine((object) => Object.keys(object).length <= 10, 'At most 10 keys.')
    .optional(),
});

const MAX_RECORDS_PER_REQUEST = 1000;

const loadRecordsSchema = z.strictObject({
  records: z.array(recordSchema).min(1).max(MAX_RECORDS_PER_REQUEST),
});

const transitionSchema = z.strictObject({
  status: z.enum(DATASET_STATUSES),
});

function validationError(res, error) {
  return res.status(400).json({ error: 'Validation Error', details: error.issues });
}

function conflict(res, code, message, extra = {}) {
  return res.status(409).json({ error: 'Conflict', code, message, ...extra });
}

function serialize(dataset) {
  return {
    id: dataset.id,
    name: dataset.name,
    description: dataset.description,
    source: dataset.source,
    recordCount: dataset.recordCount,
    status: dataset.status,
    allowedTransitions: allowedTransitions(dataset.status),
    createdAt: dataset.createdAt,
    updatedAt: dataset.updatedAt,
  };
}

// Returns the dataset, or sends 400/404 and returns null.
async function loadDataset(req, res, options = {}) {
  const id = Number(req.params.datasetId);

  if (!Number.isSafeInteger(id) || id <= 0) {
    res.status(400).json({
      error: 'Validation Error',
      message: 'Dataset ID must be a positive integer.',
    });
    return null;
  }

  const dataset = await Dataset.findByPk(id, options);

  if (!dataset) {
    res.status(404).json({ error: 'Not Found', message: 'Dataset was not found.' });
    return null;
  }

  return dataset;
}

router.post('/', requireAuth, requireRole('admin'), async (req, res, next) => {
  try {
    const parsed = createSchema.safeParse(req.body);

    if (!parsed.success) return validationError(res, parsed.error);

    const dataset = await Dataset.create({
      ...parsed.data,
      recordCount: 0,
      status: 'pending',
      createdBy: req.user.id,
    });

    return res.status(201).json({ dataset: serialize(dataset) });
  } catch (error) {
    return next(error);
  }
});

router.get('/:datasetId', requireAuth, async (req, res, next) => {
  try {
    const dataset = await loadDataset(req, res);

    if (!dataset) return undefined;

    return res.status(200).json({ dataset: serialize(dataset) });
  } catch (error) {
    return next(error);
  }
});

// Add records to a pending dataset (up to 1000 per request).
router.post(
  '/:datasetId/records',
  requireAuth,
  requireRole('admin'),
  async (req, res, next) => {
    try {
      const parsed = loadRecordsSchema.safeParse(req.body);

      if (!parsed.success) return validationError(res, parsed.error);

      const dataset = await loadDataset(req, res);

      if (!dataset) return undefined;

      if (!canLoadRecords(dataset.status)) {
        return conflict(
          res,
          'DATASET_NOT_PENDING',
          `Records can only be added while the dataset is pending (it is ${dataset.status}).`
        );
      }

      const rows = parsed.data.records.map((record) => ({
        datasetId: dataset.id,
        timestamp: new Date(record.timestamp),
        category: record.category,
        region: record.region,
        value: record.value,
        metadata: record.metadata ?? null,
      }));

      // Check the state again inside the lock, insert, then recount from the table,
      // so recordCount can never drift from the real number of rows.
      const added = await withDatasetLock(dataset.id, async () => {
        const stillPending = await Dataset.count({
          where: { id: dataset.id, status: 'pending' },
        });

        if (stillPending === 0) return null;

        await DataRecord.bulkCreate(rows);
        await sequelize.query(
          `UPDATE datasets
              SET recordCount = (SELECT COUNT(*) FROM data_records WHERE datasetId = :id)
            WHERE id = :id`,
          { replacements: { id: dataset.id } }
        );

        return rows.length;
      });

      if (added === null) {
        return conflict(
          res,
          'DATASET_NOT_PENDING',
          'Records can only be added while the dataset is pending.'
        );
      }

      await dataset.reload();

      return res.status(201).json({ added, dataset: serialize(dataset) });
    } catch (error) {
      return next(error);
    }
  }
);

// Change the state of a dataset according to the lifecycle rules.
router.patch(
  '/:datasetId/status',
  requireAuth,
  requireRole('admin'),
  async (req, res, next) => {
    try {
      const parsed = transitionSchema.safeParse(req.body);

      if (!parsed.success) return validationError(res, parsed.error);

      const dataset = await loadDataset(req, res);

      if (!dataset) return undefined;

      const from = dataset.status;
      const to = parsed.data.status;

      if (!canTransition(from, to)) {
        return conflict(
          res,
          'INVALID_TRANSITION',
          `A ${from} dataset cannot become ${to}.`,
          { allowedTransitions: allowedTransitions(from) }
        );
      }

      // One atomic UPDATE: the state must still be `from`, and processing/ready need at
      // least one real row. The row count is taken from the table, not from the counter.
      const needsRecords = to === 'processing' || to === 'ready';

      const result = await withDatasetLock(dataset.id, async () => {
        const [, changed] = await sequelize.query(
          `UPDATE datasets
              SET status = :to,
                  recordCount = (SELECT COUNT(*) FROM data_records WHERE datasetId = :id),
                  updatedAt = :now
            WHERE id = :id
              AND status = :from
              AND (:needsRecords = 0
                   OR EXISTS (SELECT 1 FROM data_records WHERE datasetId = :id))`,
          {
            type: QueryTypes.UPDATE,
            replacements: {
              id: dataset.id,
              from,
              to,
              needsRecords: needsRecords ? 1 : 0,
              now: new Date().toISOString().replace('T', ' ').replace('Z', ' +00:00'),
            },
          }
        );

        if (changed > 0) return { ok: true };

        // Nothing changed: find out why, to answer precisely.
        const current = await Dataset.findByPk(dataset.id, { attributes: ['status'] });

        return current?.status === from
          ? { code: 'DATASET_EMPTY' }
          : { code: 'STATE_CHANGED' };
      });

      if (result.code === 'DATASET_EMPTY') {
        return conflict(
          res,
          'DATASET_EMPTY',
          'A dataset without records cannot be processed or marked ready.'
        );
      }

      if (result.code === 'STATE_CHANGED') {
        return conflict(
          res,
          'STATE_CHANGED',
          'The dataset state was changed by another request. Reload and try again.'
        );
      }

      await dataset.reload();

      return res.status(200).json({ dataset: serialize(dataset) });
    } catch (error) {
      return next(error);
    }
  }
);

// Delete a dataset with its records and saved analyses (database cascade).
router.delete(
  '/:datasetId',
  requireAuth,
  requireRole('admin'),
  async (req, res, next) => {
    try {
      const dataset = await loadDataset(req, res);

      if (!dataset) return undefined;

      if (!canDelete(dataset.status)) {
        return conflict(
          res,
          'DATASET_PROCESSING',
          'A dataset that is being processed cannot be deleted.'
        );
      }

      // Conditional delete: refuses if the dataset entered "processing" meanwhile.
      const deleted = await Dataset.destroy({
        where: { id: dataset.id, status: dataset.status },
      });

      if (deleted !== 1) {
        return conflict(
          res,
          'STATE_CHANGED',
          'The dataset state was changed by another request. Reload and try again.'
        );
      }

      return res.status(204).end();
    } catch (error) {
      return next(error);
    }
  }
);

export default router;
