// CSV helpers (RFC 4180 quoting, CRLF line endings).

// Spreadsheet programs run text that starts with = + - @ as a formula.
// Text fields starting with those characters are prefixed with an apostrophe
// so that user-controlled data cannot execute in Excel or Sheets.
const FORMULA_START = /^[=+\-@\t\r]/;

export function escapeCsvField(value) {
  if (value === null || value === undefined) {
    return '';
  }

  // Real numbers are written as they are (a negative number is not a formula).
  if (typeof value === 'number') {
    return String(value);
  }

  let text = String(value);

  if (FORMULA_START.test(text)) {
    text = `'${text}`;
  }

  if (/[",\r\n]/.test(text)) {
    text = `"${text.replaceAll('"', '""')}"`;
  }

  return text;
}

export function toCsvLine(fields) {
  return `${fields.map(escapeCsvField).join(',')}\r\n`;
}
