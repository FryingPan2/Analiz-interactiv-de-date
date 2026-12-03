# DBP — Data-Intensive Query Optimization Results

## Dataset

- Database: SQLite
- Table: `data_records`
- Dataset ID: 1
- Total seeded records: 100,000
- Benchmark query: Filter by dataset and region, sort by value descending, return 50 records.

## Before optimization

- Existing index used: `data_records_dataset_id_timestamp`
- SQLite query plan required a temporary B-tree for sorting.
- Number of benchmark executions: 10
- Average execution time: 1,052.974 ms

## Optimization applied

Created a composite index:

```sql
CREATE INDEX IF NOT EXISTS idx_records_dataset_region_value
ON data_records (datasetId, region, value);
```

The index supports filtering by dataset and region and ordering by value.

## After optimization

- Index used: `idx_records_dataset_region_value`
- SQLite reported a covering index search.
- Temporary sorting step was eliminated.
- Number of benchmark executions: 10
- Average execution time: 0.898 ms

The measured average was approximately 1,173 times faster. This is an initial benchmark result; additional repeated runs would provide a more stable performance estimate.

## Pagination verification

- Page size: 50 records
- Page 1 returned: 50 records
- Page 2 returned: 50 records
- Duplicate IDs between pages: 0
- Pagination correctness: Passed

## Memory efficiency

The benchmark uses SQL `LIMIT` and `OFFSET` to retrieve only the requested page. It does not load all 100,000 records into application memory.

## Conclusion

The composite index improved the query execution plan by allowing SQLite to filter and order records using one covering index. Pagination remained correct, and the query retrieves only the requested records.

