import { Router } from 'express';
import { z } from 'zod';

import { Dataset, SavedAnalysis, User } from '../models/index.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

// The configuration is stored as JSON, so it is validated strictly:
// only known keys with known values can be saved.
const configurationSchema = z.strictObject({
  groupBy: z.enum(['category', 'region', 'month']).default('category'),
  metric: z
    .enum([
      'recordCount',
      'totalValue',
      'averageValue',
      'minimumValue',
      'maximumValue',
    ])
    .default('totalValue'),
  view: z.enum(['chart', 'table']).default('chart'),
  category: z.string().max(60).default(''),
  region: z.string().max(80).default(''),
  sortBy: z
    .enum(['timestamp', 'category', 'region', 'value'])
    .default('timestamp'),
  sortOrder: z.enum(['ASC', 'DESC']).default('DESC'),
  limit: z.number().int().min(1).max(100).default(25),
});

const nameSchema = z.string().trim().min(2).max(120);
const descriptionSchema = z.string().trim().max(1000).nullable();

const createSchema = z.strictObject({
  datasetId: z.number().int().positive(),
  name: nameSchema,
  description: descriptionSchema.optional(),
  configuration: configurationSchema,
});

const updateSchema = z
  .strictObject({
    name: nameSchema.optional(),
    description: descriptionSchema.optional(),
    configuration: configurationSchema.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Provide at least one field to update.',
  });

const listSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  datasetId: z.coerce.number().int().positive().optional(),
  scope: z.enum(['own', 'all']).default('own'),
});

const includeRelations = [
  { model: Dataset, as: 'dataset', attributes: ['id', 'name'] },
  { model: User, as: 'creator', attributes: ['id', 'username'] },
];

function validationError(res, error) {
  return res.status(400).json({
    error: 'Validation Error',
    details: error.issues,
  });
}

function serialize(analysis) {
  return {
    id: analysis.id,
    name: analysis.name,
    description: analysis.description,
    datasetId: analysis.datasetId,
    datasetName: analysis.dataset?.name ?? null,
    ownerId: analysis.createdBy,
    ownerUsername: analysis.creator?.username ?? null,
    configuration: analysis.configuration,
    createdAt: analysis.createdAt,
    updatedAt: analysis.updatedAt,
  };
}

function isUniqueNameError(error) {
  return error?.name === 'SequelizeUniqueConstraintError';
}

// Find an analysis the current user may see.
// Analysts only see their own; to them other people's analyses do not exist.
async function loadVisibleAnalysis(req, res) {
  const id = Number(req.params.id);

  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({
      error: 'Validation Error',
      message: 'Analysis ID must be a positive integer.',
    });
    return null;
  }

  const analysis = await SavedAnalysis.findByPk(id, {
    include: includeRelations,
  });

  const isOwner = analysis?.createdBy === req.user.id;
  const isAdmin = req.user.role === 'admin';

  if (!analysis || (!isOwner && !isAdmin)) {
    res.status(404).json({
      error: 'Not Found',
      message: 'Analysis was not found.',
    });
    return null;
  }

  return analysis;
}

// Create a saved analysis.
router.post('/', requireAuth, async (req, res, next) => {
  try {
    const validation = createSchema.safeParse(req.body);

    if (!validation.success) {
      return validationError(res, validation.error);
    }

    const { datasetId, name, description, configuration } = validation.data;

    const dataset = await Dataset.findByPk(datasetId);

    if (!dataset) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Dataset was not found.',
      });
    }

    let analysis;

    try {
      analysis = await SavedAnalysis.create({
        name,
        description: description ?? null,
        configuration,
        datasetId,
        createdBy: req.user.id,
      });
    } catch (error) {
      if (isUniqueNameError(error)) {
        return res.status(409).json({
          error: 'Conflict',
          message: 'You already have an analysis with this name.',
        });
      }
      throw error;
    }

    const created = await SavedAnalysis.findByPk(analysis.id, {
      include: includeRelations,
    });

    return res.status(201).json({ analysis: serialize(created) });
  } catch (error) {
    next(error);
  }
});

// List analyses. Analysts get their own; administrators may ask for all.
router.get('/', requireAuth, async (req, res, next) => {
  try {
    const validation = listSchema.safeParse(req.query);

    if (!validation.success) {
      return validationError(res, validation.error);
    }

    const { page, limit, datasetId, scope } = validation.data;

    if (scope === 'all' && req.user.role !== 'admin') {
      return res.status(403).json({
        error: 'Forbidden',
        message: 'Only administrators can list every analysis.',
      });
    }

    const where = {};

    if (scope === 'own') {
      where.createdBy = req.user.id;
    }

    if (datasetId) {
      where.datasetId = datasetId;
    }

    const { count, rows } = await SavedAnalysis.findAndCountAll({
      where,
      include: includeRelations,
      order: [
        ['createdAt', 'DESC'],
        ['id', 'DESC'],
      ],
      limit,
      offset: (page - 1) * limit,
      distinct: true,
    });

    return res.status(200).json({
      count,
      page,
      limit,
      totalPages: Math.ceil(count / limit),
      scope,
      analyses: rows.map(serialize),
    });
  } catch (error) {
    next(error);
  }
});

router.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const analysis = await loadVisibleAnalysis(req, res);

    if (!analysis) return undefined;

    return res.status(200).json({ analysis: serialize(analysis) });
  } catch (error) {
    next(error);
  }
});

// Only the owner may change an analysis (not even an administrator).
router.patch('/:id', requireAuth, async (req, res, next) => {
  try {
    const analysis = await loadVisibleAnalysis(req, res);

    if (!analysis) return undefined;

    if (analysis.createdBy !== req.user.id) {
      return res.status(403).json({
        error: 'Forbidden',
        message: 'Only the owner can change an analysis.',
      });
    }

    const validation = updateSchema.safeParse(req.body);

    if (!validation.success) {
      return validationError(res, validation.error);
    }

    try {
      await analysis.update(validation.data);
    } catch (error) {
      if (isUniqueNameError(error)) {
        return res.status(409).json({
          error: 'Conflict',
          message: 'You already have an analysis with this name.',
        });
      }
      throw error;
    }

    return res.status(200).json({ analysis: serialize(analysis) });
  } catch (error) {
    next(error);
  }
});

// The owner or an administrator may delete an analysis.
router.delete('/:id', requireAuth, async (req, res, next) => {
  try {
    const analysis = await loadVisibleAnalysis(req, res);

    if (!analysis) return undefined;

    await analysis.destroy();

    return res.status(204).end();
  } catch (error) {
    next(error);
  }
});

export default router;
