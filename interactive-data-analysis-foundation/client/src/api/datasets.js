import { apiFetch } from './http.js';

export const SORT_FIELDS = ['timestamp', 'category', 'region', 'value'];
export const PAGE_SIZES = [10, 25, 50, 100];

export const DEFAULT_QUERY = {
  page: 1,
  limit: 25,
  sortBy: 'timestamp',
  sortOrder: 'DESC',
  category: '',
  region: '',
};

// Convert explorer state into a query string for the records endpoint.
// Empty filters are omitted so the server does not receive blank values.
export function buildRecordsQuery(query) {
  const merged = { ...DEFAULT_QUERY, ...query };
  const params = new URLSearchParams();

  params.set('page', String(merged.page));
  params.set('limit', String(merged.limit));
  params.set('sortBy', merged.sortBy);
  params.set('sortOrder', merged.sortOrder);

  if (merged.category) {
    params.set('category', merged.category);
  }

  if (merged.region) {
    params.set('region', merged.region);
  }

  return params.toString();
}

export function fetchDatasets(signal) {
  return apiFetch('/datasets', { signal });
}

export function fetchFilters(datasetId, signal) {
  return apiFetch(`/datasets/${datasetId}/filters`, { signal });
}

export function fetchRecords(datasetId, query, signal) {
  return apiFetch(
    `/datasets/${datasetId}/records?${buildRecordsQuery(query)}`,
    { signal }
  );
}

export const GROUP_OPTIONS = [
  { value: 'category', label: 'Category' },
  { value: 'region', label: 'Region' },
  { value: 'month', label: 'Month' },
];

// Query string for the aggregation endpoint; empty filters are omitted.
export function buildAggregationQuery({ groupBy = 'category', category, region } = {}) {
  const params = new URLSearchParams();

  params.set('groupBy', groupBy);

  if (category) {
    params.set('category', category);
  }

  if (region) {
    params.set('region', region);
  }

  return params.toString();
}

export function fetchAggregations(datasetId, options, signal) {
  return apiFetch(
    `/datasets/${datasetId}/aggregations?${buildAggregationQuery(options)}`,
    { signal }
  );
}
