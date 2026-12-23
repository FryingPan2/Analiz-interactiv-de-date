
import { Router } from 'express';

import { Dataset, DataRecord } from '../models/index.js';
import { requireAuth } from '../middleware/auth.js';

import { fn, col, literal, Op } from 'sequelize';
import { once } from 'node:events';
import { toCsvLine } from '../services/csv.js';
import { enrichRecord } from '../services/enrichmentService.js';

const router = Router();

// Get all datasets available to the logged-in user.
router.get('/', requireAuth, async (req, res, next) => {
  try {
    const datasets = await Dataset.findAll({
      attributes: [
        'id',
        'name',
        'description',
        'source',
        'recordCount',
        'status',
        'createdAt',
      ],
      order: [['createdAt', 'DESC']],
    });

    return res.status(200).json({
      count: datasets.length,
      datasets,
    });
  } catch (error) {
    next(error);
  }
});

//-import { DataRecord } from '../models/index.js';


// router.get('/:datasetId/records', requireAuth, async (req, res, next) => {
//   try {
//     const datasetId = Number(req.params.datasetId);

//     if (!Number.isInteger(datasetId) || datasetId <= 0) {
//       return res.status(400).json({
//         error: 'Validation Error',
//         message: 'Dataset ID must be a positive integer.',
//       });
//     }

//     const { category, region } = req.query;

//     const where = {
//       datasetId,
//     };

//     if (category) {
//       where.category = category;
//     }

//     if (region) {
//       where.region = region;
//     }

//     const records = await DataRecord.findAll({
//       where,
//       attributes: [
//         'id',
//         'datasetId',
//         'timestamp',
//         'category',
//         'region',
//         'value',
//       ],
//       order: [['timestamp', 'DESC']],
//     });

//     return res.status(200).json({
//       count: records.length,
//       filters: {
//         category: category || null,
//         region: region || null,
//       },
//       records,
//     });
//   } catch (error) {
//     next(error);
//   }
// });



 // Get the data required for the Web Worker benchmark.
router.get('/:datasetId/worker-data', requireAuth, async (req, res, next) => {
  try {
    const datasetId = Number(req.params.datasetId);

    if (!Number.isInteger(datasetId) || datasetId <= 0) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'Dataset ID must be a positive integer.',
      });
    }

    // Confirm that the requested dataset exists.
    const dataset = await Dataset.findByPk(datasetId);

    if (!dataset) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Dataset was not found.',
      });
    }

    // Return only the fields needed for the benchmark.
    const records = await DataRecord.findAll({
      where: { datasetId },
      attributes: ['id', 'value'],
      order: [['id', 'ASC']],
      raw: true,
    });

    return res.status(200).json({
      datasetId,
      count: records.length,
      records,
    });
  } catch (error) {
    next(error);
  }
});



// Get records belonging to a dataset, with optional filters.
router.get('/:datasetId/records', requireAuth, async (req, res, next) => {
  try {
    const datasetId = Number(req.params.datasetId);

    if (!Number.isInteger(datasetId) || datasetId <= 0) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'Dataset ID must be a positive integer.',
      });
    }

    // Read pagination, sorting and filtering options.
    const {
      category,
      region,
      page = '1',
      limit = '50',
      sortBy = 'timestamp',
      sortOrder = 'DESC',
    } = req.query;

    const pageNumber = Number(page);
    const pageSize = Number(limit);

    // Validate pagination.
    if (
      !Number.isInteger(pageNumber) ||
      pageNumber < 1 ||
      !Number.isInteger(pageSize) ||
      pageSize < 1 ||
      pageSize > 100
    ) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'Page must be positive and limit must be between 1 and 100.',
      });
    }

    // Only allow sorting by these database columns.
    const allowedSortFields = [
      'timestamp',
      'value',
      'category',
      'region',
    ];

    if (!allowedSortFields.includes(sortBy)) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'Invalid sort field.',
      });
    }

    const normalizedSortOrder = sortOrder.toUpperCase();

    if (!['ASC', 'DESC'].includes(normalizedSortOrder)) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'Sort order must be ASC or DESC.',
      });
    }

    // Build database filters.
    const where = {
      datasetId,
    };

    if (category) {
      where.category = category;
    }

    if (region) {
      where.region = region;
    }

    // Calculate how many records to skip.
    const offset = (pageNumber - 1) * pageSize;

    // Retrieve only the requested page.
    const { count, rows } = await DataRecord.findAndCountAll({
      where,
      attributes: [
        'id',
        'datasetId',
        'timestamp',
        'category',
        'region',
        'value',
      ],
      order: [[sortBy, normalizedSortOrder], ['id', 'ASC']],
      limit: pageSize,
      offset,
    });

    return res.status(200).json({
      count,
      page: pageNumber,
      limit: pageSize,
      totalPages: Math.ceil(count / pageSize),
      sortBy,
      sortOrder: normalizedSortOrder,
      filters: {
        category: category || null,
        region: region || null,
      },
      records: rows,
    });
  } catch (error) {
    next(error);
  }
});



// Binary download of the record values for browser-side computation (WRK).
// The body is a little-endian Float64 array (8 bytes per record, ordered by
// id), which is about 4x smaller than the same numbers as JSON objects and
// can be handed to a Web Worker without copying.
router.get('/:datasetId/values', requireAuth, async (req, res, next) => {
  try {
    const datasetId = Number(req.params.datasetId);

    if (!Number.isInteger(datasetId) || datasetId <= 0) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'Dataset ID must be a positive integer.',
      });
    }

    const { category, region } = req.query;

    if (
      (category !== undefined && typeof category !== 'string') ||
      (region !== undefined && typeof region !== 'string')
    ) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'Filters must be single text values.',
      });
    }

    const dataset = await Dataset.findByPk(datasetId);

    if (!dataset) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Dataset was not found.',
      });
    }

    const where = { datasetId };

    if (category) {
      where.category = category;
    }

    if (region) {
      where.region = region;
    }

    const rows = await DataRecord.findAll({
      attributes: ['value'],
      where,
      order: [['id', 'ASC']],
      raw: true,
    });

    const buffer = Buffer.allocUnsafe(rows.length * 8);

    rows.forEach((row, index) => {
      buffer.writeDoubleLE(Number(row.value), index * 8);
    });

    res.set({
      'Content-Type': 'application/octet-stream',
      'Cache-Control': 'private, no-store',
      'X-Record-Count': String(rows.length),
    });

    return res.status(200).send(buffer);
  } catch (error) {
    next(error);
  }
});

// Export the (filtered) records of a dataset as a CSV download.
// Rows are read in batches ordered by id (keyset pagination) and written to
// the response as they arrive, so memory use does not depend on dataset size.
const EXPORT_BATCH_SIZE = 5000;

router.get('/:datasetId/export.csv', requireAuth, async (req, res, next) => {
  try {
    const datasetId = Number(req.params.datasetId);

    if (!Number.isInteger(datasetId) || datasetId <= 0) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'Dataset ID must be a positive integer.',
      });
    }

    const { category, region } = req.query;

    if (
      (category !== undefined && typeof category !== 'string') ||
      (region !== undefined && typeof region !== 'string')
    ) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'Filters must be single text values.',
      });
    }

    const dataset = await Dataset.findByPk(datasetId);

    if (!dataset) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Dataset was not found.',
      });
    }

    const where = { datasetId };

    if (category) {
      where.category = category;
    }

    if (region) {
      where.region = region;
    }

    res.set({
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="dataset-${datasetId}-records.csv"`,
      'Cache-Control': 'private, no-store',
    });

    res.write(toCsvLine(['id', 'timestamp', 'category', 'region', 'value']));

    let lastId = 0;

    while (!res.destroyed) {
      const rows = await DataRecord.findAll({
        attributes: ['id', 'timestamp', 'category', 'region', 'value'],
        where: { ...where, id: { [Op.gt]: lastId } },
        order: [['id', 'ASC']],
        limit: EXPORT_BATCH_SIZE,
      });

      if (rows.length === 0) {
        break;
      }

      const chunk = rows
        .map((row) =>
          toCsvLine([
            row.id,
            row.timestamp.toISOString(),
            row.category,
            row.region,
            Number(row.value),
          ])
        )
        .join('');

      lastId = rows[rows.length - 1].id;

      // Respect backpressure from slow clients.
      if (!res.write(chunk)) {
        await once(res, 'drain');
      }
    }

    return res.end();
  } catch (error) {
    // After the first byte was sent a JSON error is no longer possible.
    if (res.headersSent) {
      return res.destroy(error);
    }
    return next(error);
  }
});

// Get the distinct categories and regions available for filtering.
router.get('/:datasetId/filters', requireAuth, async (req, res, next) => {
  try {
    const datasetId = Number(req.params.datasetId);

    if (!Number.isInteger(datasetId) || datasetId <= 0) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'Dataset ID must be a positive integer.',
      });
    }

    const [categoryRows, regionRows] = await Promise.all([
      DataRecord.findAll({
        attributes: [[fn('DISTINCT', col('category')), 'category']],
        where: { datasetId },
        order: [['category', 'ASC']],
        raw: true,
      }),
      DataRecord.findAll({
        attributes: [[fn('DISTINCT', col('region')), 'region']],
        where: { datasetId },
        order: [['region', 'ASC']],
        raw: true,
      }),
    ]);

    return res.status(200).json({
      datasetId,
      categories: categoryRows.map((row) => row.category),
      regions: regionRows.map((row) => row.region),
    });
  } catch (error) {
    next(error);
  }
});

// How the aggregation endpoint can group records.
const AGGREGATION_GROUPS = {
  category: col('category'),
  region: col('region'),
  // One bucket per calendar month, e.g. "2026-01".
  month: literal("strftime('%Y-%m', timestamp)"),
};

// Get aggregated statistics for a dataset.
// Query: groupBy=category|region|month (default category),
//        optional category / region filters.
router.get('/:datasetId/aggregations', requireAuth, async (req, res, next) => {
  try {
    const datasetId = Number(req.params.datasetId);

    if (!Number.isInteger(datasetId) || datasetId <= 0) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'Dataset ID must be a positive integer.',
      });
    }

    const { groupBy = 'category', category, region } = req.query;

    if (
      typeof groupBy !== 'string' ||
      !Object.hasOwn(AGGREGATION_GROUPS, groupBy)
    ) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'groupBy must be category, region or month.',
      });
    }

    if (
      (category !== undefined && typeof category !== 'string') ||
      (region !== undefined && typeof region !== 'string')
    ) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'Filters must be single text values.',
      });
    }

    const where = { datasetId };

    if (category) {
      where.category = category;
    }

    if (region) {
      where.region = region;
    }

    const groupExpression = AGGREGATION_GROUPS[groupBy];

    const attributes = [
      [groupExpression, 'label'],
      [fn('COUNT', col('id')), 'recordCount'],
      [fn('SUM', col('value')), 'totalValue'],
      [fn('AVG', col('value')), 'averageValue'],
      [fn('MIN', col('value')), 'minimumValue'],
      [fn('MAX', col('value')), 'maximumValue'],
    ];

    // Keep the original "category" field for existing API consumers.
    if (groupBy === 'category') {
      attributes.unshift('category');
    }

    const results = await DataRecord.findAll({
      attributes,
      where,
      group: [groupExpression],
      order: [[literal('label'), 'ASC']],
      raw: true,
    });

    return res.status(200).json({
      datasetId,
      groupBy,
      filters: {
        category: category || null,
        region: region || null,
      },
      aggregations: results,
    });
  } catch (error) {
    next(error);
  }
});

// Enrich a dataset record using the simulated external service.
router.get(
  '/:datasetId/records/:recordId/enrichment',
  requireAuth,
  async (req, res, next) => {
    try {
      const datasetId = Number(req.params.datasetId);
      const recordId = Number(req.params.recordId);

      // Validate the dataset and record IDs.
      if (
        !Number.isInteger(datasetId) ||
        datasetId <= 0 ||
        !Number.isInteger(recordId) ||
        recordId <= 0
      ) {
        return res.status(400).json({
          error: 'Validation Error',
          message: 'Dataset ID and record ID must be positive integers.',
        });
      }

      // Only allow the supported simulation scenarios.
      const scenario = req.query.scenario || 'success';
      const allowedScenarios = ['success', 'failure', 'timeout'];

      if (
        typeof scenario !== 'string' ||
        !allowedScenarios.includes(scenario)
      ) {
        return res.status(400).json({
          error: 'Validation Error',
          message: 'Scenario must be success, failure, or timeout.',
        });
      }

      // Find the record inside the requested dataset.
      const record = await DataRecord.findOne({
        where: {
          id: recordId,
          datasetId,
        },
        raw: true,
      });

      if (!record) {
        return res.status(404).json({
          error: 'Not Found',
          message: 'Record was not found in this dataset.',
        });
      }

      // Request additional information from the simulated service.
      const enrichment = await enrichRecord(record, scenario);

      return res.status(200).json({
        datasetId,
        recordId,
        enrichment,
      });
    } catch (error) {
      // Convert simulated external-service errors into HTTP responses.
      if (error.code === 'SERVICE_UNAVAILABLE') {
        return res.status(503).json({
          error: 'Service Unavailable',
          message: 'The enrichment service is temporarily unavailable.',
        });
      }

      if (error.code === 'ETIMEDOUT') {
        return res.status(504).json({
          error: 'Gateway Timeout',
          message: 'The enrichment service timed out.',
        });
      }

      next(error);
    }
  }
);


export default router;
