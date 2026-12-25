
import { Router } from 'express';

import { Dataset, DataRecord } from '../models/index.js';
import { requireAuth } from '../middleware/auth.js';
import { sequelize } from '../db.js';

import { fn, col, literal, Op } from 'sequelize';
import { once } from 'node:events';
import { toCsvLine } from '../services/csv.js';
import { enrichRecord } from '../services/enrichmentService.js';
import { allowedTransitions } from '../services/datasetLifecycle.js';

const router = Router();

// Datasets are looked up by primary key before reading their records, so an unknown
// id gives a clear 404 instead of an empty successful answer.
async function datasetExists(datasetId) {
  return (await Dataset.findByPk(datasetId, { attributes: ['id'] })) !== null;
}

function datasetNotFound(res) {
  return res.status(404).json({
    error: 'Not Found',
    message: 'Dataset was not found.',
  });
}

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
      datasets: datasets.map((dataset) => ({
        ...dataset.toJSON(),
        allowedTransitions: allowedTransitions(dataset.status),
      })),
    });
  } catch (error) {
    next(error);
  }
});

//-import { DataRecord } from '../models/index.js';


// router.get('/:datasetId/records', requireAuth, async (req, res, next) => {
//   try {
//     const datasetId = Number(req.params.datasetId);

//     if (!Number.isSafeInteger(datasetId) || datasetId <= 0) {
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

    if (!Number.isSafeInteger(datasetId) || datasetId <= 0) {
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



// Records are sorted by the requested column and then by id in the SAME
// direction. That makes the order total (no record can be skipped or repeated
// between pages) and lets the composite indexes of db/indexes.js deliver rows
// already in order.
const RECORD_SORT_FIELDS = ['timestamp', 'value', 'category', 'region'];

// A cursor identifies the last row of a page: its sort value and its id.
function encodeCursor(row, sortBy) {
  let value;

  if (sortBy === 'timestamp') {
    value = row.timestamp.toISOString();
  } else if (sortBy === 'value') {
    value = Number(row.value);
  } else {
    value = row[sortBy];
  }

  return Buffer.from(JSON.stringify({ v: value, id: row.id })).toString(
    'base64url'
  );
}

function decodeCursor(text, sortBy) {
  try {
    const cursor = JSON.parse(Buffer.from(text, 'base64url').toString('utf8'));

    if (!Number.isInteger(cursor?.id) || cursor.id <= 0) return null;

    const validType =
      sortBy === 'value'
        ? typeof cursor.v === 'number' && Number.isFinite(cursor.v)
        : typeof cursor.v === 'string' &&
          (sortBy !== 'timestamp' || !Number.isNaN(Date.parse(cursor.v)));

    return validType ? cursor : null;
  } catch {
    return null;
  }
}

// "Rows after the cursor" as a row-value comparison. SQLite can answer it
// directly from an index, so the cost does not grow with the page number.
// sortBy is whitelisted and the value is escaped before it reaches the query.
function cursorCondition(sortBy, sortOrder, cursor) {
  const operator = sortOrder === 'ASC' ? '>' : '<';
  const boundary = sortBy === 'timestamp' ? new Date(cursor.v) : cursor.v;

  return literal(
    `(\`${sortBy}\`, \`id\`) ${operator} (${sequelize.escape(boundary)}, ${cursor.id})`
  );
}

// Get records belonging to a dataset: filters, sorting and two pagination
// styles. page=N (offset) allows jumping to any page; after=<cursor> (keyset)
// continues after the last row of the previous page at constant cost.
router.get('/:datasetId/records', requireAuth, async (req, res, next) => {
  try {
    const datasetId = Number(req.params.datasetId);

    if (!Number.isSafeInteger(datasetId) || datasetId <= 0) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'Dataset ID must be a positive integer.',
      });
    }

    if (!(await datasetExists(datasetId))) {
      return datasetNotFound(res);
    }

    const {
      category,
      region,
      page,
      limit = '50',
      sortBy = 'timestamp',
      sortOrder = 'DESC',
      after,
    } = req.query;

    if (
      [category, region, page, limit, sortBy, sortOrder, after].some(
        (value) => value !== undefined && typeof value !== 'string'
      )
    ) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'Query parameters must be single text values.',
      });
    }

    const pageNumber = Number(page ?? '1');
    const pageSize = Number(limit);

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

    if (!RECORD_SORT_FIELDS.includes(sortBy)) {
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

    let cursor = null;

    if (after !== undefined) {
      if (pageNumber !== 1) {
        return res.status(400).json({
          error: 'Validation Error',
          message: 'Use either page or after, not both.',
        });
      }

      cursor = decodeCursor(after, sortBy);

      if (!cursor) {
        return res.status(400).json({
          error: 'Validation Error',
          message: 'The cursor is invalid for this sort field.',
        });
      }
    }

    const where = { datasetId };

    if (category) {
      where.category = category;
    }

    if (region) {
      where.region = region;
    }

    const pageWhere = cursor
      ? {
          [Op.and]: [
            where,
            cursorCondition(sortBy, normalizedSortOrder, cursor),
          ],
        }
      : where;

    // One extra row tells whether a further page exists.
    const [count, fetched] = await Promise.all([
      DataRecord.count({ where }),
      DataRecord.findAll({
        where: pageWhere,
        attributes: ['id', 'datasetId', 'timestamp', 'category', 'region', 'value'],
        order: [
          [sortBy, normalizedSortOrder],
          ['id', normalizedSortOrder],
        ],
        limit: pageSize + 1,
        offset: cursor ? 0 : (pageNumber - 1) * pageSize,
      }),
    ]);

    const rows = fetched.slice(0, pageSize);
    const nextCursor =
      fetched.length > pageSize
        ? encodeCursor(rows[rows.length - 1], sortBy)
        : null;

    return res.status(200).json({
      count,
      page: cursor ? null : pageNumber,
      limit: pageSize,
      totalPages: Math.ceil(count / pageSize),
      nextCursor,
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

    if (!Number.isSafeInteger(datasetId) || datasetId <= 0) {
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

    if (!Number.isSafeInteger(datasetId) || datasetId <= 0) {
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

    if (!Number.isSafeInteger(datasetId) || datasetId <= 0) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'Dataset ID must be a positive integer.',
      });
    }

    if (!(await datasetExists(datasetId))) {
      return datasetNotFound(res);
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

    if (!Number.isSafeInteger(datasetId) || datasetId <= 0) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'Dataset ID must be a positive integer.',
      });
    }

    if (!(await datasetExists(datasetId))) {
      return datasetNotFound(res);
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
