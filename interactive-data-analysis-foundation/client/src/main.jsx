
import React from 'react';
import { createRoot } from 'react-dom/client';
import WorkerBenchmark from './features/analysis/WorkerBenchmark.jsx';
import './styles.css';

function App() {
  return (
    <main className="welcome">
      <h1>Interactive Data Analysis Platform</h1>
      <p>
        Compare main-thread and Web Worker performance
        using 100,000 dataset records.
      </p>

      <WorkerBenchmark />
    </main>
  );
}

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
