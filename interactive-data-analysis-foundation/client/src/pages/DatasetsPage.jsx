import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchDatasets } from '../api/datasets.js';
import { useAuth } from '../features/auth/AuthContext.jsx';
import DatasetAdminControls from '../components/DatasetAdminControls.jsx';
import NewDatasetForm from '../components/NewDatasetForm.jsx';
import { formatDateTime, formatNumber } from '../utils/format.js';

export default function DatasetsPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [datasets, setDatasets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async (signal) => {
    try {
      const data = await fetchDatasets(signal);
      setDatasets(data.datasets);
      setError('');
    } catch (fetchError) {
      if (fetchError.name !== 'AbortError') setError(fetchError.message);
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const reload = useCallback(() => load(), [load]);

  if (loading) return <p className="status-message">Loading datasets…</p>;

  if (error) {
    return (
      <p className="error-message" role="alert">
        Could not load datasets: {error}
      </p>
    );
  }

  return (
    <section>
      <h1>Datasets</h1>

      {isAdmin && <NewDatasetForm onCreated={reload} />}

      {datasets.length === 0 ? (
        <p className="status-message">
          No datasets found. Run the seeder:{' '}
          <code>npm run seed --workspace server</code>
        </p>
      ) : (
        <div className="dataset-grid">
          {datasets.map((dataset) => (
            <article className="card" key={dataset.id}>
              <h2>{dataset.name}</h2>
              <p>{dataset.description}</p>
              <dl className="meta-list">
                <dt>Records</dt>
                <dd>{formatNumber(dataset.recordCount, 0)}</dd>
                <dt>Status</dt>
                <dd>{dataset.status}</dd>
                <dt>Created</dt>
                <dd>{formatDateTime(dataset.createdAt)}</dd>
              </dl>
              <Link className="button-link" to={`/datasets/${dataset.id}`}>
                Explore
              </Link>
              {isAdmin && <DatasetAdminControls dataset={dataset} onChanged={reload} />}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
