
export async function fetchWorkerData(datasetId) {
  const response = await fetch(
    `/api/datasets/${datasetId}/worker-data`,
    {
      credentials: 'include',
    }
  );

  if (!response.ok) {
    throw new Error(
      `Failed to load worker data: HTTP ${response.status}`
    );
  }

  const data = await response.json();

  return data.records;
}
