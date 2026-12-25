// Deterministic sample rows for the "Add sample records" button, so a demo
// dataset can be created from the interface without uploading a file.

const CATEGORIES = ['Electronics', 'Furniture', 'Clothing', 'Food', 'Sports'];
const REGIONS = ['North', 'South', 'East', 'West', 'Central'];

// Small linear congruential generator: same seed, same rows.
function createRandom(seed) {
  let state = seed >>> 0;

  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function generateSampleRecords(count, seed = 1) {
  const random = createRandom(seed);
  const start = Date.UTC(2026, 0, 1);
  const dayMs = 24 * 60 * 60 * 1000;

  return Array.from({ length: count }, () => ({
    timestamp: new Date(start + Math.floor(random() * 365) * dayMs).toISOString(),
    category: CATEGORIES[Math.floor(random() * CATEGORIES.length)],
    region: REGIONS[Math.floor(random() * REGIONS.length)],
    value: Math.round(random() * 100000) / 100,
  }));
}
