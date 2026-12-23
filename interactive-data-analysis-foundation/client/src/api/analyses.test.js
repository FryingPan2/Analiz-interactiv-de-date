import { describe, expect, it } from 'vitest';
import { buildConfiguration, configurationToSearch } from './analyses.js';

describe('buildConfiguration', () => {
  it('keeps only the stored keys and fills in defaults', () => {
    const configuration = buildConfiguration({
      page: 7,
      groupBy: 'region',
      category: 'Food',
    });

    expect(configuration).toEqual({
      groupBy: 'region',
      metric: 'totalValue',
      view: 'chart',
      category: 'Food',
      region: '',
      sortBy: 'timestamp',
      sortOrder: 'DESC',
      limit: 25,
    });
    expect(configuration).not.toHaveProperty('page');
  });
});

describe('configurationToSearch', () => {
  it('omits default values', () => {
    expect(configurationToSearch(buildConfiguration({}))).toBe('');
  });

  it('round-trips a changed configuration', () => {
    const configuration = buildConfiguration({
      groupBy: 'month',
      view: 'table',
      region: 'North',
      limit: 50,
    });

    const params = new URLSearchParams(configurationToSearch(configuration));

    expect(params.get('groupBy')).toBe('month');
    expect(params.get('view')).toBe('table');
    expect(params.get('region')).toBe('North');
    expect(params.get('limit')).toBe('50');
    expect(params.has('metric')).toBe(false);
  });
});
