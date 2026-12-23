// DBP benchmark: query plans and timings over the 100,000-row dataset.
//
//   npm run bench:dbp            (from the project root, after npm run seed)
//
// The experiment runs on a PRIVATE COPY of the seeded database
// (server/data/dbp-benchmark.sqlite), so the real database is never changed.
// It compares three index states of the data_records table:
//
//   none       primary key only (every query scans the table)
//   milestone2 the four indexes created in milestone 2
//   optimized  the current set from src/db/indexes.js
//
// and also measures: tie-break direction, offset vs keyset pagination, the
// write cost of indexes, and N+1 queries vs eager loading.
// Results are printed and written to docs/dbp-benchmark-output.md.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const dataDirectory = path.resolve(here, '../../data');
const sourceFile = path.join(dataDirectory, 'database.sqlite');
const copyFile = path.join(dataDirectory, 'dbp-benchmark.sqlite');
const outputFile = path.resolve(here, '../../../docs/dbp-benchmark-output.md');

const WARMUP = 3;
const RUNS = Number(process.env.DBP_RUNS || 15);

if (!fs.existsSync(sourceFile)) {
  console.error('database.sqlite not found. Run: npm run seed --workspace server');
  process.exit(1);
}

fs.copyFileSync(sourceFile, copyFile);
process.env.BENCHMARK_DATABASE = copyFile;

// Imported after the variable is set, so the models use the private copy.
const { sequelize } = await import('../db.js');
const { RECORD_INDEXES, LEGACY_RECORD_INDEXES, createIndexSql } = await import('../db/indexes.js');
const { SavedAnalysis, Dataset, User } = await import('../models/index.js');

const MILESTONE2_INDEXES = [
  { name: 'data_records_dataset_id', fields: ['datasetId'] },
  { name: 'data_records_dataset_id_timestamp', fields: ['datasetId', 'timestamp'] },
  { name: 'data_records_dataset_id_category', fields: ['datasetId', 'category'] },
  { name: 'idx_records_dataset_region_value', fields: ['datasetId', 'region', 'value'] },
];

const STATES = [
  { key: 'none', label: 'No index', indexes: [] },
  { key: 'milestone2', label: 'Milestone 2 (4 indexes)', indexes: MILESTONE2_INDEXES },
  { key: 'optimized', label: 'Optimized (5 covering indexes)', indexes: RECORD_INDEXES },
];

async function rows(sql) {
  const [result] = await sequelize.query(sql);
  return result;
}

async function setIndexes(indexes, table = 'data_records') {
  const existing = await rows(
    `SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = '${table}' AND sql IS NOT NULL`
  );

  for (const { name } of existing) {
    await sequelize.query(`DROP INDEX IF EXISTS ${name}`);
  }

  for (const index of indexes) {
    await sequelize.query(createIndexSql(index, table));
  }

  await sequelize.query('DROP TABLE IF EXISTS sqlite_stat1');
  await sequelize.query(`ANALYZE ${table}`);
}

function stats(times) {
  const sorted = [...times].sort((a, b) => a - b);
  const pick = (fraction) => sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * fraction) - 1)];

  return { median: pick(0.5), p95: pick(0.95), min: sorted[0] };
}

async function measure(sql) {
  let result;

  for (let index = 0; index < WARMUP; index += 1) {
    result = await rows(sql);
  }

  const times = [];

  for (let index = 0; index < RUNS; index += 1) {
    const startedAt = performance.now();
    result = await rows(sql);
    times.push(performance.now() - startedAt);
  }

  return { ...stats(times), result };
}

async function plan(sql) {
  const details = (await rows(`EXPLAIN QUERY PLAN ${sql}`)).map((row) => row.detail);
  const text = details.join('; ');

  return {
    text,
    covering: text.includes('COVERING INDEX'),
    sorts: text.includes('USE TEMP B-TREE'),
    scan: /SCAN data_records(?! USING)/.test(text),
  };
}

function planLabel(p) {
  const parts = [];
  parts.push(p.scan ? 'full scan' : 'index');
  if (p.covering) parts.push('covering');
  if (p.sorts) parts.push('sort step');
  return parts.join(', ');
}

// Numbers rounded to 10 significant digits: SUM/AVG may differ in the last
// digits when the rows are visited in a different order.
function normalize(result) {
  return JSON.stringify(result, (key, value) =>
    typeof value === 'number' ? Number(value.toPrecision(10)) : value
  );
}

function fixed(number, digits = 2) {
  return number.toFixed(digits);
}

const [{ id: datasetId }] = await rows('SELECT id FROM datasets ORDER BY id LIMIT 1');
const [{ total }] = await rows(`SELECT COUNT(*) AS total FROM data_records WHERE datasetId = ${datasetId}`);

if (total < 100000) {
  console.warn(`Warning: the dataset has ${total} rows; the brief asks for 100,000.`);
}

const BASE = `FROM data_records WHERE datasetId = ${datasetId}`;
const COLUMNS = 'SELECT id, timestamp, category, region, value';
const MONTH = "strftime('%Y-%m', timestamp)";
const AGG = 'COUNT(id) AS n, SUM(value) AS s, AVG(value) AS a, MIN(value) AS lo, MAX(value) AS hi';

const SCENARIOS = [
  ['List, newest first (default view)', `${COLUMNS} ${BASE} ORDER BY timestamp DESC, id DESC LIMIT 25`],
  ['List, category filter, newest first', `${COLUMNS} ${BASE} AND category = 'Food' ORDER BY timestamp DESC, id DESC LIMIT 25`],
  ['List, region filter, newest first', `${COLUMNS} ${BASE} AND region = 'North' ORDER BY timestamp DESC, id DESC LIMIT 25`],
  ['List, category + region, highest value', `${COLUMNS} ${BASE} AND category = 'Food' AND region = 'North' ORDER BY value DESC, id DESC LIMIT 25`],
  ['List, category filter, highest value', `${COLUMNS} ${BASE} AND category = 'Food' ORDER BY value DESC, id DESC LIMIT 25`],
  ['List, region filter, highest value', `${COLUMNS} ${BASE} AND region = 'North' ORDER BY value DESC, id DESC LIMIT 25`],
  ['List, no filter, highest value', `${COLUMNS} ${BASE} ORDER BY value DESC, id DESC LIMIT 25`],
  ['Count, category + region', `SELECT COUNT(*) AS n ${BASE} AND category = 'Food' AND region = 'North'`],
  ['Count, region', `SELECT COUNT(*) AS n ${BASE} AND region = 'North'`],
  ['Aggregate by category', `SELECT category AS label, ${AGG} ${BASE} GROUP BY category ORDER BY label`],
  ['Aggregate by region', `SELECT region AS label, ${AGG} ${BASE} GROUP BY region ORDER BY label`],
  ['Aggregate by month', `SELECT ${MONTH} AS label, ${AGG} ${BASE} GROUP BY ${MONTH} ORDER BY label`],
  ['Aggregate by month, category filter', `SELECT ${MONTH} AS label, ${AGG} ${BASE} AND category = 'Food' GROUP BY ${MONTH} ORDER BY label`],
  ['Distinct categories (filter dropdown)', `SELECT DISTINCT category ${BASE} ORDER BY category`],
];

const output = [];
const log = (line = '') => {
  console.log(line);
  output.push(line);
};

// ---------------------------------------------------------------- environment
const [{ version }] = await rows('SELECT sqlite_version() AS version');

log('# DBP benchmark output (generated)');
log();
log(`Generated by \`npm run bench:dbp\` on ${new Date().toISOString()}.`);
log();
log('## Environment');
log();
log(`- CPU: ${os.cpus()[0].model} (${os.cpus().length} logical cores)`);
log(`- Memory: ${(os.totalmem() / 1024 ** 3).toFixed(1)} GB`);
log(`- OS: ${os.type()} ${os.release()} (${os.platform()} ${os.arch()})`);
log(`- Node.js: ${process.version}`);
log(`- SQLite: ${version}`);
log(`- Rows in dataset ${datasetId}: ${Number(total).toLocaleString('en-US')}`);
log(`- Repetitions per measurement: ${RUNS} (after ${WARMUP} warm-up runs); table shows median and p95 in milliseconds`);
log('- Queries are executed in-process (no HTTP), so the numbers isolate the database cost');
log();

// ------------------------------------------------------- 1. index states
log('## 1. Query timings and plans by index state');
log();

const results = {};

for (const state of STATES) {
  await setIndexes(state.indexes);
  console.error(`Measuring: ${state.label}…`);

  results[state.key] = [];

  for (const [name, sql] of SCENARIOS) {
    const timing = await measure(sql);
    results[state.key].push({ name, ...timing, plan: await plan(sql) });
  }
}

log('| Query | ' + STATES.map((s) => `${s.label} median / p95 (ms)`).join(' | ') + ' | Optimized plan | Same result |');
log('|---|' + STATES.map(() => '---:').join('|') + '|---|:---:|');

SCENARIOS.forEach(([name], index) => {
  const cells = STATES.map((state) => {
    const entry = results[state.key][index];
    return `${fixed(entry.median)} / ${fixed(entry.p95)}`;
  });

  const reference = normalize(results.none[index].result);
  const same = STATES.every((state) => normalize(results[state.key][index].result) === reference);

  log(`| ${name} | ${cells.join(' | ')} | ${planLabel(results.optimized[index].plan)} | ${same ? 'yes' : 'NO'} |`);
});

log();
log('"Same result" compares the rows returned in the three states (numbers rounded to 10 significant digits).');
log();
log('### Query plans (optimized state)');
log();

SCENARIOS.forEach(([name], index) => {
  log(`- **${name}**: ${results.optimized[index].plan.text}`);
});

log();

// --------------------------------------------------- 2. tie-break direction
log('## 2. Tie-break direction (ORDER BY column, id)');
log();
log('The milestone-2 API used `ORDER BY <column> <dir>, id ASC`. The current API uses the same direction for both columns.');
log();
log('| Query | Index state | id ASC median (ms) | id same direction median (ms) | Plan with id ASC | Plan with same direction |');
log('|---|---|---:|---:|---|---|');

const tieQueries = [
  ['List, category filter, newest first', (tie) => `${COLUMNS} ${BASE} AND category = 'Food' ORDER BY timestamp DESC, id ${tie} LIMIT 25`],
  ['List, category + region, highest value', (tie) => `${COLUMNS} ${BASE} AND category = 'Food' AND region = 'North' ORDER BY value DESC, id ${tie} LIMIT 25`],
  ['List, no filter, highest value', (tie) => `${COLUMNS} ${BASE} ORDER BY value DESC, id ${tie} LIMIT 25`],
];

for (const state of STATES.slice(1)) {
  await setIndexes(state.indexes);

  for (const [name, build] of tieQueries) {
    const ascending = await measure(build('ASC'));
    const matching = await measure(build('DESC'));
    log(`| ${name} | ${state.label} | ${fixed(ascending.median)} | ${fixed(matching.median)} | ${planLabel(await plan(build('ASC')))} | ${planLabel(await plan(build('DESC')))} |`);
  }
}

log();

// ------------------------------------------------ 3. offset vs keyset paging
await setIndexes(RECORD_INDEXES);

log('## 3. Offset vs keyset pagination (optimized indexes, sorted by value DESC, 25 rows per page)');
log();
log('| Page starts at row | OFFSET median (ms) | Keyset median (ms) | Same 25 rows |');
log('|---:|---:|---:|:---:|');

for (const offset of [0, 1000, 10000, 50000, 90000, 99950]) {
  const offsetSql = `${COLUMNS} ${BASE} ORDER BY value DESC, id DESC LIMIT 25 OFFSET ${offset}`;
  let keysetSql = offsetSql;

  if (offset > 0) {
    const [boundary] = await rows(`SELECT value, id ${BASE} ORDER BY value DESC, id DESC LIMIT 1 OFFSET ${offset - 1}`);
    keysetSql = `${COLUMNS} ${BASE} AND (value, id) < (${boundary.value}, ${boundary.id}) ORDER BY value DESC, id DESC LIMIT 25`;
  }

  const withOffset = await measure(offsetSql);
  const withKeyset = await measure(keysetSql);
  const same = normalize(withOffset.result) === normalize(withKeyset.result);

  log(`| ${offset.toLocaleString('en-US')} | ${fixed(withOffset.median, 3)} | ${fixed(withKeyset.median, 3)} | ${same ? 'yes' : 'NO'} |`);
}

log();

// ------------------------------------------------------- 4. write cost
log('## 4. Cost of the indexes on writes');
log();
log('Copying all rows of the dataset into a scratch table that has the index set of each state.');
log();
log('| Index state | Insert all rows with indexes in place (ms) | Build indexes on the full table (ms) |');
log('|---|---:|---:|');

const SCRATCH_SCHEMA = `CREATE TABLE scratch_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT, datasetId INTEGER NOT NULL, timestamp DATETIME NOT NULL,
  category VARCHAR(60) NOT NULL, region VARCHAR(80) NOT NULL, value FLOAT NOT NULL, metadata JSON,
  createdAt DATETIME NOT NULL, updatedAt DATETIME NOT NULL)`;
const COPY_ROWS = `INSERT INTO scratch_records (datasetId, timestamp, category, region, value, createdAt, updatedAt)
  SELECT datasetId, timestamp, category, region, value, createdAt, updatedAt FROM data_records ORDER BY id`;

for (const state of STATES) {
  const insertTimes = [];
  const buildTimes = [];

  for (let run = 0; run < 3; run += 1) {
    await sequelize.query('DROP TABLE IF EXISTS scratch_records');
    await sequelize.query(SCRATCH_SCHEMA);
    for (const index of state.indexes) {
      await sequelize.query(createIndexSql({ ...index, name: `scratch_${index.name}` }, 'scratch_records'));
    }
    let startedAt = performance.now();
    await sequelize.query(COPY_ROWS);
    insertTimes.push(performance.now() - startedAt);

    await sequelize.query('DROP TABLE IF EXISTS scratch_records');
    await sequelize.query(SCRATCH_SCHEMA);
    await sequelize.query(COPY_ROWS);
    startedAt = performance.now();
    for (const index of state.indexes) {
      await sequelize.query(createIndexSql({ ...index, name: `scratch_${index.name}` }, 'scratch_records'));
    }
    buildTimes.push(performance.now() - startedAt);
  }

  log(`| ${state.label} | ${fixed(stats(insertTimes).median, 0)} | ${fixed(stats(buildTimes).median, 0)} |`);
}

await sequelize.query('DROP TABLE IF EXISTS scratch_records');
log();
log('Median of 3 runs.');
log();

// ----------------------------------------------------------- 5. N+1
log('## 5. N+1 queries vs eager loading (saved analyses list)');
log();

const [owner] = await User.findAll({ limit: 1 });
const dataset = await Dataset.findOne();

await SavedAnalysis.destroy({ where: {} });
await SavedAnalysis.bulkCreate(
  Array.from({ length: 300 }, (_, index) => ({
    name: `benchmark-${index}`,
    configuration: { groupBy: 'category' },
    datasetId: dataset.id,
    createdBy: owner.id,
  }))
);

async function countQueries(work) {
  let queries = 0;
  const times = [];

  for (let run = 0; run < RUNS; run += 1) {
    queries = 0;
    const startedAt = performance.now();
    await work(() => {
      queries += 1;
    });
    times.push(performance.now() - startedAt);
  }

  return { queries, median: stats(times).median };
}

const naive = await countQueries(async (count) => {
  const analyses = await SavedAnalysis.findAll({ limit: 100, order: [['id', 'DESC']], logging: count });

  for (const analysis of analyses) {
    await Dataset.findByPk(analysis.datasetId, { logging: count });
    await User.findByPk(analysis.createdBy, { logging: count });
  }
});

const eager = await countQueries(async (count) => {
  await SavedAnalysis.findAll({
    limit: 100,
    order: [['id', 'DESC']],
    include: [
      { model: Dataset, as: 'dataset', attributes: ['id', 'name'] },
      { model: User, as: 'creator', attributes: ['id', 'username'] },
    ],
    logging: count,
  });
});

log('Listing 100 saved analyses together with dataset name and owner name.');
log();
log('| Approach | SQL queries | Median time (ms) |');
log('|---|---:|---:|');
log(`| N+1 (one extra query per row and relation) | ${naive.queries} | ${fixed(naive.median)} |`);
log(`| Eager loading (\`include\`, one JOIN query) | ${eager.queries} | ${fixed(eager.median)} |`);
log();

await sequelize.close();
fs.rmSync(copyFile, { force: true });

fs.writeFileSync(outputFile, `${output.join('\n')}\n`);
console.error(`\nResults written to ${path.relative(process.cwd(), outputFile)}`);
