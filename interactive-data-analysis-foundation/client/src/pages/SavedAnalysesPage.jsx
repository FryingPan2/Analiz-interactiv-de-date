import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Pagination from '../components/Pagination.jsx';
import {
  configurationToSearch,
  deleteAnalysis,
  listAnalyses,
} from '../api/analyses.js';
import { useAuth } from '../features/auth/AuthContext.jsx';
import { formatDateTime } from '../utils/format.js';

export default function SavedAnalysesPage() {
  const { user } = useAuth();
  const isAdmin = user.role === 'admin';

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [scope, setScope] = useState('own');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');

    listAnalyses({ page, limit, scope }, controller.signal)
      .then((response) => {
        // Deleting the last item of a page: go back one page.
        if (response.analyses.length === 0 && page > 1) {
          setPage(page - 1);
          return;
        }
        setData(response);
        setLoading(false);
      })
      .catch((fetchError) => {
        if (fetchError.name === 'AbortError') return;
        setError(fetchError.message);
        setLoading(false);
      });

    return () => controller.abort();
  }, [page, limit, scope, reloadKey]);

  const handleDelete = useCallback(async (analysis) => {
    if (!window.confirm(`Delete the analysis "${analysis.name}"?`)) return;

    try {
      await deleteAnalysis(analysis.id);
      setReloadKey((key) => key + 1);
    } catch (deleteError) {
      setError(deleteError.message);
    }
  }, []);

  const analyses = data?.analyses ?? [];

  return (
    <section>
      <h1>Saved analyses</h1>

      {isAdmin && (
        <label className="inline-check">
          <input
            type="checkbox"
            checked={scope === 'all'}
            onChange={(event) => {
              setPage(1);
              setScope(event.target.checked ? 'all' : 'own');
            }}
          />{' '}
          Show analyses of all users (administrator)
        </label>
      )}

      {error && (
        <p className="error-message" role="alert">
          {error}
        </p>
      )}

      {loading && <p className="status-message">Loading analyses…</p>}

      {!loading && !error && analyses.length === 0 && (
        <p className="status-message">
          Nothing saved yet. Open a dataset, adjust the filters and charts, and use
          “Save analysis”.
        </p>
      )}

      {analyses.length > 0 && (
        <div className="table-wrapper" aria-busy={loading}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Dataset</th>
                {scope === 'all' && <th>Owner</th>}
                <th>Saved</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {analyses.map((analysis) => (
                <tr key={analysis.id}>
                  <td>{analysis.name}</td>
                  <td>{analysis.datasetName}</td>
                  {scope === 'all' && <td>{analysis.ownerUsername}</td>}
                  <td>{formatDateTime(analysis.createdAt)}</td>
                  <td className="row-actions">
                    <Link
                      className="button-link"
                      to={`/datasets/${analysis.datasetId}?${configurationToSearch(
                        analysis.configuration
                      )}`}
                    >
                      Open
                    </Link>
                    <button type="button" onClick={() => handleDelete(analysis)}>
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {data && data.count > 0 && (
        <Pagination
          page={data.page}
          limit={data.limit}
          total={data.count}
          totalPages={data.totalPages}
          disabled={loading}
          onPageChange={setPage}
          onLimitChange={(value) => {
            setPage(1);
            setLimit(value);
          }}
        />
      )}
    </section>
  );
}
