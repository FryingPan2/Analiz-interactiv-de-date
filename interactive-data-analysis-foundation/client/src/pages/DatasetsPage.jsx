import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchDatasets } from '../api/datasets.js';
import { formatDateTime, formatNumber } from '../utils/format.js';

export default function DatasetsPage() {
  const [datasets, setDatasets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();

    fetchDatasets(controller.signal)
      .then((data) => setDatasets(data.datasets))
      .catch((fetchError) => {
        if (fetchError.name !== 'AbortError') setError(fetchError.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, []);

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
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
