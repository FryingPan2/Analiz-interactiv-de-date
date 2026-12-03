
import { describe, it, expect } from 'vitest';
import { sequelize } from '../db.js';

describe('Database Configuration', () => {
  it('should use a separate database for automated tests', () => {
    expect(sequelize.options.storage).toContain(
      'test-database.sqlite'
    );
  });
});
