import WorkerBenchmark from '../features/analysis/WorkerBenchmark.jsx';

export default function BenchmarkPage() {
  return (
    <section>
      <h1>WRK benchmark</h1>
      <p>
        Compare main-thread and Web Worker performance using the 100,000
        records of the seeded dataset.
      </p>
      <WorkerBenchmark />
    </section>
  );
}
