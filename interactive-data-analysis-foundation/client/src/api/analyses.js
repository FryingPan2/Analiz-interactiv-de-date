import { DEFAULT_QUERY } from './datasets.js';
import { apiFetch } from './http.js';

const CONFIGURATION_KEYS = [
  'groupBy',
  'metric',
  'view',
  'category',
  'region',
  'sortBy',
  'sortOrder',
  'limit',
];

// The part of the explorer state that is stored with a saved analysis.
export function buildConfiguration(query) {
  const configuration = {};

  for (const key of CONFIGURATION_KEYS) {
    configuration[key] = query[key] ?? DEFAULT_QUERY[key];
  }

  return configuration;
}

// Query string that reopens the explorer with a saved configuration.
export function configurationToSearch(configuration) {
  const params = new URLSearchParams();

  for (const key of CONFIGURATION_KEYS) {
    const value = configuration?.[key];

    if (value !== undefined && value !== '' && value !== DEFAULT_QUERY[key]) {
      params.set(key, String(value));
    }
  }

  return params.toString();
}

export function createAnalysis({ datasetId, name, description, configuration }) {
  return apiFetch('/analyses', {
    method: 'POST',
    body: { datasetId, name, description, configuration },
  });
}

export function listAnalyses({ page = 1, limit = 10, scope = 'own' } = {}, signal) {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
    scope,
  });

  return apiFetch(`/analyses?${params.toString()}`, { signal });
}

export function deleteAnalysis(id) {
  return apiFetch(`/analyses/${id}`, { method: 'DELETE' });
}
