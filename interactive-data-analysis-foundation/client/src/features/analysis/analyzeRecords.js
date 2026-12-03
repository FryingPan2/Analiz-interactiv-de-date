
// Calculate statistics directly on the main browser thread.
export function analyzeRecords(records) {
  const startTime = performance.now();

  let total = 0;
  let minimum = Infinity;
  let maximum = -Infinity;

  for (const record of records) {
    const value = Number(record.value);

    total += value;

    if (value < minimum) {
      minimum = value;
    }

    if (value > maximum) {
      maximum = value;
    }
  }

  return {
    recordCount: records.length,
    total,
    average: records.length > 0
      ? total / records.length
      : 0,
    minimum: records.length > 0 ? minimum : null,
    maximum: records.length > 0 ? maximum : null,
    executionTime: performance.now() - startTime,
  };
}
