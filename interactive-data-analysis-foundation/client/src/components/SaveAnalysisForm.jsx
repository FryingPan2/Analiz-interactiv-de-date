import { useState } from 'react';
import { Link } from 'react-router-dom';
import { buildConfiguration, createAnalysis } from '../api/analyses.js';

// Saves the current explorer configuration (grouping, metric, filters, sorting).
export default function SaveAnalysisForm({ datasetId, query }) {
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null); // { type, text }

  async function handleSubmit(event) {
    event.preventDefault();
    setSaving(true);
    setMessage(null);

    try {
      await createAnalysis({
        datasetId: Number(datasetId),
        name,
        configuration: buildConfiguration(query),
      });
      setName('');
      setMessage({ type: 'success', text: 'Analysis saved.' });
    } catch (saveError) {
      setMessage({ type: 'error', text: saveError.message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="card save-form" onSubmit={handleSubmit}>
      <label>
        Save this view as an analysis
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="e.g. Food sales by month"
          minLength={2}
          maxLength={120}
          required
        />
      </label>

      <button type="submit" disabled={saving}>
        {saving ? 'Saving…' : 'Save analysis'}
      </button>

      {message?.type === 'success' && (
        <span className="success-message" role="status">
          {message.text} <Link to="/analyses">View saved analyses</Link>
        </span>
      )}

      {message?.type === 'error' && (
        <span className="error-message" role="alert">
          {message.text}
        </span>
      )}
    </form>
  );
}
