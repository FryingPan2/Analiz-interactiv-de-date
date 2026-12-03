
import { describe, it, expect } from 'vitest';
import { enrichRecord } from '../services/enrichmentService.js';

describe('Enrichment Service', () => {
  const sampleRecord = {
    category: 'Electronics',
    region: 'North',
    value: 5000,
  };

  it('should enrich a record successfully', async () => {
    const result = await enrichRecord(sampleRecord);

    expect(result).toEqual({
      provider: 'Local Enrichment Simulator',
      categorySegment: 'Technology',
      regionalDemand: 'High',
      valueBand: 'Medium',
    });
  });

  it('should simulate an external service failure', async () => {
    await expect(
      enrichRecord(sampleRecord, 'failure')
    ).rejects.toThrow(
      'The simulated external service is unavailable.'
    );
  });

  it('should simulate a timeout', async () => {
    await expect(
      enrichRecord(sampleRecord, 'timeout')
    ).rejects.toThrow(
      'The simulated external service timed out.'
    );
  });

  it('should reject unsupported scenarios', async () => {
    await expect(
      enrichRecord(sampleRecord, 'unknown')
    ).rejects.toThrow(
      'Unsupported simulation scenario.'
    );
  });
});
