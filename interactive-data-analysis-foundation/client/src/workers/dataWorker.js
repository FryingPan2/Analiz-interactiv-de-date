
// This code runs in a separate background thread,
// away from the browser's main user interface.

self.onmessage = (event) => {
  const { records } = event.data;

  const startTime = performance.now();

  // Calculate statistics for all records.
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

  const average = records.length > 0
    ? total / records.length
    : 0;

  const executionTime = performance.now() - startTime;

  // Send the results back to the main browser thread.
  self.postMessage({
    recordCount: records.length,
    total,
    average,
    minimum: records.length > 0 ? minimum : null,
    maximum: records.length > 0 ? maximum : null,
    executionTime,
  });
};
