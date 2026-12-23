import { describe, expect, it } from 'vitest';
import { escapeCsvField, toCsvLine } from '../services/csv.js';

describe('escapeCsvField', () => {
  it('leaves simple text and numbers unchanged', () => {
    expect(escapeCsvField('Food')).toBe('Food');
    expect(escapeCsvField(42.5)).toBe('42.5');
    expect(escapeCsvField(-3)).toBe('-3');
  });

  it('writes null and undefined as empty fields', () => {
    expect(escapeCsvField(null)).toBe('');
    expect(escapeCsvField(undefined)).toBe('');
  });

  it('quotes fields with commas, quotes and line breaks', () => {
    expect(escapeCsvField('a,b')).toBe('"a,b"');
    expect(escapeCsvField('say "hi"')).toBe('"say ""hi"""');
    expect(escapeCsvField('line1\nline2')).toBe('"line1\nline2"');
  });

  it('neutralises spreadsheet formulas in text', () => {
    expect(escapeCsvField('=1+1')).toBe("'=1+1");
    expect(escapeCsvField('+cmd')).toBe("'+cmd");
    expect(escapeCsvField('-2+3')).toBe("'-2+3");
    expect(escapeCsvField('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(escapeCsvField('=HYPERLINK("http://x","y")')).toBe(
      '"\'=HYPERLINK(""http://x"",""y"")"'
    );
  });
});

describe('toCsvLine', () => {
  it('joins fields with commas and ends with CRLF', () => {
    expect(toCsvLine([1, 'a,b', null])).toBe('1,"a,b",\r\n');
  });
});
