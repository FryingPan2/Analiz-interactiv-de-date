import WorkerBenchmark from '../features/analysis/WorkerBenchmark.jsx';
import WrkLab from '../features/analysis/WrkLab.jsx';

export default function BenchmarkPage() {
  return (
    <section>
      <h1>WRK: Web Worker computation</h1>
      <p>
        An expensive analysis (statistics, percentiles, histogram and a seeded bootstrap
        confidence interval) runs either on the main thread or in a Web Worker. The page
        measures compute time, total time and how long the interface stayed frozen.
      </p>

      <WrkLab />

      <details className="card legacy-benchmark">
        <summary>Original simple benchmark (milestone 2)</summary>
        <WorkerBenchmark />
      </details>
    </section>
  );
}
