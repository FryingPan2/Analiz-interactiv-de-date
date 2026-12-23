import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import AggregationPanel from '../components/AggregationPanel.jsx';
import Pagination from '../components/Pagination.jsx';
import SaveAnalysisForm from '../components/SaveAnalysisForm.jsx';
import {
  DEFAULT_QUERY,
  GROUP_OPTIONS,
  PAGE_SIZES,
  SORT_FIELDS,
  fetchFilters,
  buildExportUrl,
  fetchRecords,
} from '../api/datasets.js';
import { METRICS } from '../utils/aggregations.js';
import { formatDateTime, formatNumber } from '../utils/format.js';

const COLUMNS = [
  { field: 'timestamp', label: 'Timestamp' },
  { field: 'category', label: 'Category' },
  { field: 'region', label: 'Region' },
  { field: 'value', label: 'Value', numeric: true },
];

// Read explorer state from the URL so a view can be shared or reloaded.
function queryFromSearchParams(searchParams) {
  const page = Number(searchParams.get('page'));
  const limit = Number(searchParams.get('limit'));
  const sortBy = searchParams.get('sortBy');
  const sortOrder = (searchParams.get('sortOrder') || '').toUpperCase();

  return {
    page: Number.isInteger(page) && page >= 1 ? page : DEFAULT_QUERY.page,
    limit: PAGE_SIZES.includes(limit) ? limit : DEFAULT_QUERY.limit,
    sortBy: SORT_FIELDS.includes(sortBy) ? sortBy : DEFAULT_QUERY.sortBy,
    sortOrder: ['ASC', 'DESC'].includes(sortOrder)
      ? sortOrder
      : DEFAULT_QUERY.sortOrder,
    category: searchParams.get('category') || '',
    region: searchParams.get('region') || '',
    groupBy: GROUP_OPTIONS.some((option) => option.value === searchParams.get('groupBy'))
      ? searchParams.get('groupBy')
      : DEFAULT_QUERY.groupBy,
    metric: METRICS.some((option) => option.value === searchParams.get('metric'))
      ? searchParams.get('metric')
      : DEFAULT_QUERY.metric,
    view: ['chart', 'table'].includes(searchParams.get('view'))
      ? searchParams.get('view')
      : DEFAULT_QUERY.view,
  };
}

export default function DatasetExplorerPage() {
  const { datasetId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const query = useMemo(
    () => queryFromSearchParams(searchParams),
    [searchParams]
  );

  const [filters, setFilters] = useState({ categories: [], regions: [] });
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Load the values offered by the filter dropdowns.
  useEffect(() => {
    const controller = new AbortController();

    fetchFilters(datasetId, controller.signal)
      .then(setFilters)
      .catch(() => {
        // Filters are optional; the table still works without them.
      });

    return () => controller.abort();
  }, [datasetId]);

  // Load the current page whenever the query changes.
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');

    fetchRecords(datasetId, query, controller.signal)
      .then((data) => {
        setResult(data);
        setLoading(false);
      })
      .catch((fetchError) => {
        if (fetchError.name === 'AbortError') return;
        setError(fetchError.message);
        setLoading(false);
      });

    return () => controller.abort();
  }, [datasetId, query]);

  function updateQuery(changes) {
    const next = { ...query, ...changes };
    const params = new URLSearchParams();

    // Keep the URL short: only store values that differ from the defaults.
    for (const [key, value] of Object.entries(next)) {
      if (value !== '' && value !== DEFAULT_QUERY[key]) {
        params.set(key, String(value));
      }
    }

    setSearchParams(params);
  }

  // Changing a filter, sort or page size always returns to page 1.
  function changeFilter(changes) {
    updateQuery({ ...changes, page: 1 });
  }

  function toggleSort(field) {
    if (query.sortBy === field) {
      changeFilter({ sortOrder: query.sortOrder === 'ASC' ? 'DESC' : 'ASC' });
    } else {
      changeFilter({ sortBy: field, sortOrder: 'ASC' });
    }
  }

  function sortIndicator(field) {
    if (query.sortBy !== field) return '';
    return query.sortOrder === 'ASC' ? ' ▲' : ' ▼';
  }

  const hasFilters = query.category !== '' || query.region !== '';
  const records = result?.records ?? [];

  return (
    <section>
      <p>
        <Link to="/">← Back to datasets</Link>
      </p>
      <h1>Dataset {datasetId}</h1>

      <div className="card filter-bar">
        <label>
          Category
          <select
            value={query.category}
            onChange={(event) => changeFilter({ category: event.target.value })}
          >
            <option value="">All</option>
            {filters.categories.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </select>
        </label>

        <label>
          Region
          <select
            value={query.region}
            onChange={(event) => changeFilter({ region: event.target.value })}
          >
            <option value="">All</option>
            {filters.regions.map((region) => (
              <option key={region} value={region}>
                {region}
              </option>
            ))}
          </select>
        </label>

        <button
          type="button"
          onClick={() => changeFilter({ category: '', region: '' })}
          disabled={!hasFilters}
        >
          Clear filters
        </button>
      </div>

      <AggregationPanel
        datasetId={datasetId}
        category={query.category}
        region={query.region}
        groupBy={query.groupBy}
        metric={query.metric}
        view={query.view}
        onChange={updateQuery}
      />

      <SaveAnalysisForm datasetId={datasetId} query={query} />

      <div className="section-header">
        <h2>Records</h2>
        <a
          className="button-link"
          href={buildExportUrl(datasetId, {
            category: query.category,
            region: query.region,
          })}
        >
          Export records (CSV)
        </a>
      </div>

      {error && (
        <p className="error-message" role="alert">
          Could not load records: {error}
        </p>
      )}

      <div className="table-wrapper" aria-busy={loading}>
        <table className="data-table">
          <thead>
            <tr>
              <th>ID</th>
              {COLUMNS.map((column) => (
                <th
                  key={column.field}
                  className={column.numeric ? 'numeric' : ''}
                  aria-sort={
                    query.sortBy === column.field
                      ? query.sortOrder === 'ASC'
                        ? 'ascending'
                        : 'descending'
                      : 'none'
                  }
                >
                  <button
                    type="button"
                    className="sort-button"
                    onClick={() => toggleSort(column.field)}
                  >
                    {column.label}
                    {sortIndicator(column.field)}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className={loading ? 'is-loading' : ''}>
            {records.map((record) => (
              <tr key={record.id}>
                <td>{record.id}</td>
                <td>{formatDateTime(record.timestamp)}</td>
                <td>{record.category}</td>
                <td>{record.region}</td>
                <td className="numeric">{formatNumber(record.value)}</td>
              </tr>
            ))}

            {!loading && !error && records.length === 0 && (
              <tr>
                <td colSpan={5} className="status-message">
                  No records match the selected filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {loading && <p className="status-message">Loading records…</p>}

      {result && (
        <Pagination
          page={result.page}
          limit={result.limit}
          total={result.count}
          totalPages={result.totalPages}
          disabled={loading}
          onPageChange={(page) => updateQuery({ page })}
          onLimitChange={(limit) => changeFilter({ limit })}
        />
      )}
    </section>
  );
}
