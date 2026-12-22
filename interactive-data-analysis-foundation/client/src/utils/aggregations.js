// Metrics the user can plot. `field` is the property returned by the API.
export const METRICS = [
  { value: 'recordCount', label: 'Record count', field: 'recordCount', digits: 0 },
  { value: 'totalValue', label: 'Total value', field: 'totalValue', digits: 2 },
  { value: 'averageValue', label: 'Average value', field: 'averageValue', digits: 2 },
  { value: 'minimumValue', label: 'Minimum value', field: 'minimumValue', digits: 2 },
  { value: 'maximumValue', label: 'Maximum value', field: 'maximumValue', digits: 2 },
];

export function getMetric(value) {
  return METRICS.find((metric) => metric.value === value) ?? METRICS[0];
}

// Convert API rows (numbers may arrive as strings) into chart points.
export function toChartData(rows, metricValue) {
  const metric = getMetric(metricValue);

  return rows.map((row) => ({
    label: String(row.label),
    value: Number(row[metric.field]),
  }));
}

// Overall figures for the current filters, computed from grouped rows.
// Every grouping covers the same records, so the result does not depend on it.
export function summarize(rows) {
  if (rows.length === 0) {
    return { recordCount: 0, total: 0, average: null, minimum: null, maximum: null };
  }

  let recordCount = 0;
  let total = 0;
  let minimum = Infinity;
  let maximum = -Infinity;

  for (const row of rows) {
    recordCount += Number(row.recordCount);
    total += Number(row.totalValue);
    minimum = Math.min(minimum, Number(row.minimumValue));
    maximum = Math.max(maximum, Number(row.maximumValue));
  }

  return {
    recordCount,
    total,
    average: recordCount > 0 ? total / recordCount : null,
    minimum,
    maximum,
  };
}

// Short axis labels: 12,500 -> 12.5K
export function formatCompact(value) {
  return new Intl.NumberFormat('en-US', {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(value);
}
