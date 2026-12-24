// Definition of the load test: levels, service objectives and workload mix.
// Plain data with no k6 imports, so both the k6 scripts and the Node runner read the same values.

// Three load levels required by the specification.
export const LEVELS = {
  low: { label: 'Low', vus: 5, duration: '1m', seconds: 60 },
  medium: { label: 'Medium', vus: 25, duration: '2m', seconds: 120 },
  high: { label: 'High', vus: 50, duration: '3m', seconds: 180 },
};

// Service objectives. The topic sheet does not fix numbers, so the team states its own.
export const OBJECTIVES = {
  maxErrorRate: 0.01, // fewer than 1 % failed requests
  p95Ms: {
    login: 1500, // bcrypt hashing is deliberately slow
    aggregations: 1000, // computed over all 100,000 rows
    default: 500, // listing, filtering and paging
  },
};

export function p95Objective(operation) {
  return OBJECTIVES.p95Ms[operation] ?? OBJECTIVES.p95Ms.default;
}

// Named operations; every request carries its name in the tag `op`.
export const OPERATIONS = [
  'login',
  'datasets_list',
  'filters',
  'records_page',
  'records_filtered',
  'records_deep_page',
  'records_cursor',
  'aggregations',
];

// What a user does after logging in: relative weights of the operations that are repeated.
export const WEIGHTS = {
  records_page: 30, // browse the first pages, default order
  records_filtered: 30, // category / region filter, sorted
  aggregations: 25, // statistics for the charts
  datasets_list: 5,
  records_deep_page: 5, // jump to a far page (offset pagination)
  records_cursor: 5, // follow three pages with a cursor
};

// One iteration of the level tests is one user session:
// log in, list datasets, load filters and the first page, then OPS_PER_SESSION weighted operations.
export const SESSION = {
  operations: 5,
  thinkSecondsMin: 0.5,
  thinkSecondsMax: 1.5,
  firstStartSpreadSeconds: 5, // users do not all arrive in the same instant
};

export const SATURATION = {
  defaultSteps: [20, 40, 80, 160, 240, 320, 480, 640], // requests per second
  defaultStepSeconds: 30,
};
