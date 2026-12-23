import { describe, expect, it } from 'vitest';
import {
  buildAggregationQuery,
  buildExportUrl,
  buildRecordsQuery,
} from './datasets.js';

describe('buildRecordsQuery', () => {
  it('uses defaults and omits empty filters', () => {
    const params = new URLSearchParams(buildRecordsQuery({}));

    expect(params.get('page')).toBe('1');
    expect(params.get('limit')).toBe('25');
    expect(params.get('sortBy')).toBe('timestamp');
    expect(params.get('sortOrder')).toBe('DESC');
    expect(params.has('category')).toBe(false);
    expect(params.has('region')).toBe(false);
  });

  it('includes filters, sorting and pagination', () => {
    const params = new URLSearchParams(
      buildRecordsQuery({
        page: 3,
        limit: 50,
        sortBy: 'value',
        sortOrder: 'ASC',
        category: 'Food',
        region: 'North',
      })
    );

    expect(params.get('page')).toBe('3');
    expect(params.get('limit')).toBe('50');
    expect(params.get('sortBy')).toBe('value');
    expect(params.get('sortOrder')).toBe('ASC');
    expect(params.get('category')).toBe('Food');
    expect(params.get('region')).toBe('North');
  });

  it('encodes special characters', () => {
    const query = buildRecordsQuery({ category: 'A&B C' });

    expect(query).toContain('category=A%26B+C');
  });
});

describe('buildAggregationQuery', () => {
  it('defaults to grouping by category without filters', () => {
    expect(buildAggregationQuery()).toBe('groupBy=category');
  });

  it('includes the grouping and the active filters', () => {
    const params = new URLSearchParams(
      buildAggregationQuery({ groupBy: 'month', category: 'Food', region: '' })
    );

    expect(params.get('groupBy')).toBe('month');
    expect(params.get('category')).toBe('Food');
    expect(params.has('region')).toBe(false);
  });
});

describe('buildExportUrl', () => {
  it('points at the CSV endpoint', () => {
    expect(buildExportUrl(3)).toBe('/api/datasets/3/export.csv');
  });

  it('carries the active filters', () => {
    expect(buildExportUrl(3, { category: 'Food', region: 'North' })).toBe(
      '/api/datasets/3/export.csv?category=Food&region=North'
    );
  });
});
