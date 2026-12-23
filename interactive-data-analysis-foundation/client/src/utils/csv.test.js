import { describe, expect, it } from 'vitest';
import { aggregationsToCsvRows, toCsv } from './csv.js';

describe('toCsv', () => {
  it('writes a header and CRLF-separated rows', () => {
    expect(toCsv([{ a: 1, b: 'x' }, { a: 2, b: 'y' }])).toBe('a,b\r\n1,x\r\n2,y');
  });

  it('quotes fields that contain commas', () => {
    expect(toCsv([{ a: 'x,y' }])).toBe('a\r\n"x,y"');
  });

  it('neutralises formulas in text but keeps negative numbers', () => {
    const csv = toCsv([{ text: '=1+1', number: -5 }]);

    expect(csv).toContain("'=1+1");
    expect(csv).toContain(',-5');
  });
});

describe('aggregationsToCsvRows', () => {
  it('converts API rows into numeric export rows', () => {
    const rows = aggregationsToCsvRows(
      [
        {
          label: 'Food',
          recordCount: '2',
          totalValue: '300',
          averageValue: 150,
          minimumValue: 100,
          maximumValue: 200,
        },
      ],
      'Category'
    );

    expect(rows).toEqual([
      { Category: 'Food', Records: 2, Total: 300, Average: 150, Minimum: 100, Maximum: 200 },
    ]);
  });
});
