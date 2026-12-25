import { useState } from 'react';
import { createDataset } from '../api/datasets.js';

// Administrator form: creates an empty dataset in the "pending" state.
export default function NewDatasetForm({ onCreated }) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');

    try {
      await createDataset({ name: name.trim(), description: description.trim() });
      setName('');
      setDescription('');
      await onCreated();
    } catch (submitError) {
      setError(submitError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card new-dataset-form" onSubmit={handleSubmit}>
      <h2>New dataset</h2>

      <label>
        Dataset name
        <input value={name} onChange={(event) => setName(event.target.value)} required minLength={2} maxLength={120} />
      </label>

      <label>
        Description
        <input value={description} onChange={(event) => setDescription(event.target.value)} maxLength={2000} />
      </label>

      <button type="submit" disabled={busy}>
        {busy ? 'Creating…' : 'Create dataset'}
      </button>

      {error && (
        <p className="error-message" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
