
import { useState } from 'react';
import { fetchWorkerData } from '../../api/workerApi.js';
import { analyzeRecords } from './analyzeRecords.js';

export default function WorkerBenchmark() {
  const [username, setUsername] = useState('seed_admin');
  const [password, setPassword] = useState('');
  const [loggedIn, setLoggedIn] = useState(false);
  const [records, setRecords] = useState([]);
  const [mainResult, setMainResult] = useState(null);
  const [workerResult, setWorkerResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [mainTime, setMainTime] = useState(null);
  const [workerTime, setWorkerTime] = useState(null);
  const [heartbeatDelay, setHeartbeatDelay] = useState(null);
    
  
  
  // Log in through the browser.
  async function login() {
  try {
    setMessage('Logging in...');

    const response = await fetch('/api/auth/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      credentials: 'include',
      body: JSON.stringify({ username, password }),
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || 'Login failed.');
    }

    setLoggedIn(true);
    setPassword('');
    setMessage('Login successful. You can now load the dataset.');
  } catch (error) {
    setLoggedIn(false);
    setMessage(error.message);
  }
}
  async function loadData() {
    
    try {
      setLoading(true);
      setMessage('Loading benchmark records...');

      const data = await fetchWorkerData(1);

      setRecords(data);
      setMainResult(null);
      setWorkerResult(null);
      setMainTime(null);
      setWorkerTime(null);
      setHeartbeatDelay(null);
      setMessage(`Loaded ${data.length.toLocaleString()} records.`);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }

    // Run the calculation on the main browser thread.
  function runMainThread() {
    if (records.length === 0) {
      setMessage('Load the records first.');
      return;
    }

    setMessage('Running main-thread calculation...');

    // Give the browser time to display the status message.
    setTimeout(() => {
      // Schedule a timer before starting the calculation.
      const expectedTime = performance.now() + 50;

      setTimeout(() => {
        const delay = Math.max(
          0,
          performance.now() - expectedTime
        );

        setHeartbeatDelay(delay);
      }, 50);

      // This synchronous calculation blocks the main thread.
      const result = analyzeRecords(records);

      setMainResult(result);
      setMainTime(result.executionTime);
      setMessage('Main-thread calculation completed.');
    }, 50);
  }

  function runWorker() {
    if (records.length === 0) {
      setMessage('Load the records first.');
      return;
    }

    setMessage('Running Web Worker calculation...');

    const worker = new Worker(
      new URL('../../workers/dataWorker.js', import.meta.url),
      { type: 'module' }
    );

    const startTime = performance.now();

    worker.onmessage = (event) => {
      const result = event.data;

      setWorkerResult(result);
      setWorkerTime(performance.now() - startTime);
      setMessage('Web Worker calculation completed.');

      worker.terminate();
    };

    worker.onerror = (error) => {
      setMessage(`Worker error: ${error.message}`);
      worker.terminate();
    };

    worker.postMessage({ records });
  }

  const resultsMatch =
    mainResult &&
    workerResult &&
    mainResult.recordCount === workerResult.recordCount &&
    Math.abs(mainResult.total - workerResult.total) < 0.001 &&
    Math.abs(mainResult.average - workerResult.average) < 0.000001 &&
    mainResult.minimum === workerResult.minimum &&
    mainResult.maximum === workerResult.maximum;

  return (
    <section className="worker-benchmark">
      <h2>Web Worker Performance Benchmark</h2>

      <p>
        Compare calculations on the browser's main thread
        with calculations in a background Web Worker.
      </p>

      
<p role="status">{message}</p>

{!loggedIn && (
  <div className="login-form">
    <h3>Admin Login</h3>

    <label htmlFor="username">Username</label>
    <input
      id="username"
      value={username}
      onChange={(event) => setUsername(event.target.value)}
      placeholder="Username"
    />

    <label htmlFor="password">Password</label>
    <input
      id="password"
      type="password"
      value={password}
      onChange={(event) => setPassword(event.target.value)}
      placeholder="Password"
    />

    <button onClick={login}>Log In</button>
  </div>
)}

{loggedIn && (
  <button onClick={loadData} disabled={loading}>
    Load 100,000 Records
  </button>
)}


      <p>
        Records loaded: {records.length.toLocaleString()}
      </p>

      <div className="benchmark-actions">
        <button
          onClick={runMainThread}
          disabled={loading || records.length === 0}
        >
          Run Main-Thread Calculation
        </button>

        <button
          onClick={runWorker}
          disabled={loading || records.length === 0}
        >
          Run Web Worker Calculation
        </button>
      </div>

      {mainResult && (
        <div>
          <h3>Main Thread Results</h3>
          <p>Execution time: {mainTime.toFixed(3)} ms</p>
          <p>Records: {mainResult.recordCount}</p>
          <p>Total: {mainResult.total.toFixed(2)}</p>
          <p>Average: {mainResult.average.toFixed(2)}</p>
          <p>Minimum: {mainResult.minimum}</p>
          <p>Maximum: {mainResult.maximum}</p>
          <p>
            Timer delay during calculation: {heartbeatDelay?.toFixed(3)} ms
          </p>
        </div>
      )}

      {workerResult && (
        <div>
          <h3>Web Worker Results</h3>
          <p>Worker calculation time: {workerResult.executionTime.toFixed(3)} ms</p>
          <p>Total request time: {workerTime.toFixed(3)} ms</p>
          <p>Records: {workerResult.recordCount}</p>
          <p>Total: {workerResult.total.toFixed(2)}</p>
          <p>Average: {workerResult.average.toFixed(2)}</p>
          <p>Minimum: {workerResult.minimum}</p>
          <p>Maximum: {workerResult.maximum}</p>
        </div>
      )}

      {mainResult && workerResult && (
        <h3>
          Results equivalent: {resultsMatch ? 'Yes' : 'No'}
        </h3>
      )}
    </section>
  );
}
