// Pure analysis code shared by the main thread and the Web Worker.
//
// The same function runs in both places, and every random number comes from
// a seeded generator, so both execution modes must return identical results.
// That is the invariant the WRK package verifies.

export const DEFAULT_OPTIONS = {
  bootstrapIterations: 1000,
  histogramBins: 20,
  seed: 20261222,
};

// Small, fast, seedable pseudo-random generator (mulberry32).
export function createRandom(seed) {
  let state = seed >>> 0;

  return function random() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Percentile of an ascending array using linear interpolation.
export function percentileOfSorted(sorted, fraction) {
  if (sorted.length === 0) return null;

  const position = (sorted.length - 1) * fraction;
  const lower = Math.floor(position);
  const upper = Math.ceil(position);

  if (lower === upper) return sorted[lower];

  return sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower);
}

export function histogram(values, minimum, maximum, binCount) {
  const counts = new Array(binCount).fill(0);
  const width = (maximum - minimum) / binCount;

  for (let index = 0; index < values.length; index += 1) {
    const bin =
      width === 0
        ? 0
        : Math.min(binCount - 1, Math.floor((values[index] - minimum) / width));
    counts[bin] += 1;
  }

  return { minimum, maximum, binWidth: width, counts };
}

// Bootstrap the mean: resample with replacement `iterations` times.
// This is the expensive part: iterations x values.length operations.
export function bootstrapMean(values, iterations, seed, onProgress) {
  const length = values.length;
  const random = createRandom(seed);
  const means = new Float64Array(iterations);
  const reportEvery = Math.max(1, Math.floor(iterations / 50));

  for (let iteration = 0; iteration < iterations; iteration += 1) {
    let sum = 0;

    for (let index = 0; index < length; index += 1) {
      sum += values[(random() * length) | 0];
    }

    means[iteration] = sum / length;

    if (onProgress && (iteration + 1) % reportEvery === 0) {
      onProgress((iteration + 1) / iterations);
    }
  }

  means.sort();

  let meanOfMeans = 0;
  for (let index = 0; index < iterations; index += 1) {
    meanOfMeans += means[index];
  }
  meanOfMeans /= iterations;

  let squares = 0;
  for (let index = 0; index < iterations; index += 1) {
    squares += (means[index] - meanOfMeans) ** 2;
  }

  return {
    iterations,
    standardError: iterations > 1 ? Math.sqrt(squares / (iterations - 1)) : 0,
    ci95Low: percentileOfSorted(means, 0.025),
    ci95High: percentileOfSorted(means, 0.975),
  };
}

// Full analysis of a Float64Array of record values.
// onProgress(fraction) is called while the bootstrap runs.
export function analyzeValues(values, options = {}, onProgress) {
  const settings = { ...DEFAULT_OPTIONS, ...options };
  const count = values.length;

  if (count === 0) {
    return {
      recordCount: 0,
      mean: null,
      standardDeviation: null,
      minimum: null,
      maximum: null,
      percentiles: null,
      histogram: null,
      bootstrap: null,
    };
  }

  let sum = 0;
  let minimum = Infinity;
  let maximum = -Infinity;

  for (let index = 0; index < count; index += 1) {
    const value = values[index];
    sum += value;
    if (value < minimum) minimum = value;
    if (value > maximum) maximum = value;
  }

  const mean = sum / count;

  let squares = 0;
  for (let index = 0; index < count; index += 1) {
    squares += (values[index] - mean) ** 2;
  }

  const standardDeviation = count > 1 ? Math.sqrt(squares / (count - 1)) : 0;

  const sorted = Float64Array.from(values).sort();

  return {
    recordCount: count,
    mean,
    standardDeviation,
    minimum,
    maximum,
    percentiles: {
      p50: percentileOfSorted(sorted, 0.5),
      p90: percentileOfSorted(sorted, 0.9),
      p95: percentileOfSorted(sorted, 0.95),
      p99: percentileOfSorted(sorted, 0.99),
    },
    histogram: histogram(values, minimum, maximum, settings.histogramBins),
    bootstrap: bootstrapMean(
      values,
      settings.bootstrapIterations,
      settings.seed,
      onProgress
    ),
  };
}
