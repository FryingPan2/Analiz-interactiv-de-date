import { useState } from 'react';
import {
  addRecords,
  changeDatasetStatus,
  deleteDataset,
} from '../api/datasets.js';
import { generateSampleRecords } from '../utils/sampleRecords.js';

const SAMPLE_BATCH = 1000;

const TRANSITION_LABELS = {
  processing: 'Start processing',
  ready: 'Mark ready',
  failed: 'Mark failed',
  pending: 'Retry (back to pending)',
};

// Administrator actions for one dataset card: load sample rows, move the
// dataset through its lifecycle, delete it. The server enforces every rule;
// the buttons only offer what the server reports as allowed.
export default function DatasetAdminControls({ dataset, onChanged }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function run(action) {
    setBusy(true);
    setError('');

    try {
      await action();
      await onChanged();
    } catch (actionError) {
      setError(actionError.message);
    } finally {
      setBusy(false);
    }
  }

  function handleDelete() {
    if (!window.confirm(`Delete "${dataset.name}" with all its records and saved analyses?`)) {
      return;
    }

    run(() => deleteDataset(dataset.id));
  }

  return (
    <div className="admin-controls" aria-label={`Administrator actions for ${dataset.name}`}>
      {dataset.status === 'pending' && (
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            run(() =>
              addRecords(dataset.id, generateSampleRecords(SAMPLE_BATCH, dataset.recordCount + 1))
            )
          }
        >
          Add {SAMPLE_BATCH} sample records
        </button>
      )}

      {(dataset.allowedTransitions ?? []).map((status) => (
        <button
          type="button"
          key={status}
          disabled={busy}
          onClick={() => run(() => changeDatasetStatus(dataset.id, status))}
        >
          {TRANSITION_LABELS[status] ?? status}
        </button>
      ))}

      <button type="button" className="danger" disabled={busy} onClick={handleDelete}>
        Delete
      </button>

      {error && (
        <p className="error-message" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
