
// Simulates an external service that adds information
// to our dataset records.

const SIMULATED_DELAY_MS = 150;

// Wait for a specified amount of time.
function wait(milliseconds) {
  return new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

// Simulate external data enrichment.
export async function enrichRecord(
  record,
  scenario = 'success'
) {
  // Simulate the time needed to contact an external service.
  await wait(SIMULATED_DELAY_MS);

  // Simulate an external service failure.
  if (scenario === 'failure') {
    const error = new Error(
      'The simulated external service is unavailable.'
    );
    error.code = 'SERVICE_UNAVAILABLE';
    throw error;
  }

  // Simulate an external service timeout.
  if (scenario === 'timeout') {
    const error = new Error(
      'The simulated external service timed out.'
    );
    error.code = 'ETIMEDOUT';
    throw error;
  }

  if (scenario !== 'success') {
    throw new Error('Unsupported simulation scenario.');
  }

  // Additional information based on the record category.
  const categorySegments = {
    Electronics: 'Technology',
    Furniture: 'Home and Living',
    Clothing: 'Fashion',
    Food: 'Consumer Goods',
    Sports: 'Recreation',
  };

  // Simulated demand information for each region.
  const regionalDemand = {
    North: 'High',
    South: 'Medium',
    East: 'High',
    West: 'Medium',
    Central: 'Low',
  };

  const value = Number(record.value);

  let valueBand = 'Low';

  if (value >= 7000) {
    valueBand = 'High';
  } else if (value >= 3000) {
    valueBand = 'Medium';
  }

  // Return the additional information.
  return {
    provider: 'Local Enrichment Simulator',
    categorySegment:
      categorySegments[record.category] || 'Other',
    regionalDemand:
      regionalDemand[record.region] || 'Unknown',
    valueBand,
  };
}
