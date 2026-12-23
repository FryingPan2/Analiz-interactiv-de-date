import Papa from 'papaparse';

// CSV text for an array of objects. escapeFormulae prefixes text that starts
// with = + - @ so spreadsheets do not run it as a formula.
export function toCsv(rows) {
  return Papa.unparse(rows, { escapeFormulae: true, newline: '\r\n' });
}

// Rows shown in the aggregation table, as plain objects for export.
export function aggregationsToCsvRows(rows, groupLabel) {
  return rows.map((row) => ({
    [groupLabel]: row.label,
    Records: Number(row.recordCount),
    Total: Number(row.totalValue),
    Average: Number(row.averageValue),
    Minimum: Number(row.minimumValue),
    Maximum: Number(row.maximumValue),
  }));
}

export function downloadCsv(filename, rows) {
  const blob = new Blob([toCsv(rows)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');

  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
