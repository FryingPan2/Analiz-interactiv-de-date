import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { GROUP_OPTIONS, fetchAggregations } from '../api/datasets.js';
import {
  METRICS,
  formatCompact,
  getMetric,
  summarize,
  toChartData,
} from '../utils/aggregations.js';
import { downloadCsv, aggregationsToCsvRows } from '../utils/csv.js';
import { formatNumber } from '../utils/format.js';

// Series colour: categorical slot 1 of the reference palette.
const SERIES_COLOR = '#257de0';
const GRID_COLOR = '#e6e9f0';
const AXIS_TEXT = '#5a6475';

function ChartTooltip({ active, payload, label, metric }) {
  if (!active || !payload || payload.length === 0) return null;

  return (
    <div className="chart-tooltip">
      <div className="chart-tooltip-label">{label}</div>
      <div>
        {metric.label}: <strong>{formatNumber(payload[0].value, metric.digits)}</strong>
      </div>
    </div>
  );
}

function StatTile({ label, value }) {
  return (
    <div className="stat-tile">
      <span className="stat-label">{label}</span>
      <span className="stat-value">{value}</span>
    </div>
  );
}

export default function AggregationPanel({
  datasetId,
  category,
  region,
  groupBy,
  metric: metricValue,
  view,
  onChange,
}) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const metric = getMetric(metricValue);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');

    fetchAggregations(datasetId, { groupBy, category, region }, controller.signal)
      .then((data) => {
        setRows(data.aggregations);
        setLoading(false);
      })
      .catch((fetchError) => {
        if (fetchError.name === 'AbortError') return;
        setError(fetchError.message);
        setLoading(false);
      });

    return () => controller.abort();
  }, [datasetId, groupBy, category, region]);

  const data = toChartData(rows, metricValue);
  const summary = summarize(rows);
  const groupLabel = GROUP_OPTIONS.find((option) => option.value === groupBy).label;
  const isTimeSeries = groupBy === 'month';

  const axisProps = {
    tick: { fill: AXIS_TEXT, fontSize: 12 },
    tickLine: false,
    axisLine: { stroke: GRID_COLOR },
  };

  return (
    <section className="card aggregation-panel" aria-label="Aggregations">
      <div className="panel-header">
        <h2>Aggregations</h2>

        <div className="panel-controls">
          <label>
            Group by
            <select value={groupBy} onChange={(event) => onChange({ groupBy: event.target.value })}>
              {GROUP_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>

          <label>
            Metric
            <select value={metricValue} onChange={(event) => onChange({ metric: event.target.value })}>
              {METRICS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>

          <label>
            View
            <select value={view} onChange={(event) => onChange({ view: event.target.value })}>
              <option value="chart">Chart</option>
              <option value="table">Table</option>
            </select>
          </label>

          <button
            type="button"
            disabled={loading || rows.length === 0}
            onClick={() =>
              downloadCsv(
                `dataset-${datasetId}-by-${groupBy}.csv`,
                aggregationsToCsvRows(rows, groupLabel)
              )
            }
          >
            Download CSV
          </button>
        </div>
      </div>

      <div className="stat-tiles">
        <StatTile label="Records" value={formatNumber(summary.recordCount, 0)} />
        <StatTile label="Total value" value={formatNumber(summary.total)} />
        <StatTile label="Average" value={formatNumber(summary.average)} />
        <StatTile label="Minimum" value={formatNumber(summary.minimum)} />
        <StatTile label="Maximum" value={formatNumber(summary.maximum)} />
      </div>

      {error && (
        <p className="error-message" role="alert">
          Could not load aggregations: {error}
        </p>
      )}

      {loading && <p className="status-message">Loading aggregations…</p>}

      {!loading && !error && rows.length === 0 && (
        <p className="status-message">No records match the selected filters.</p>
      )}

      {!loading && !error && rows.length > 0 && view === 'chart' && (
        <figure className="chart-figure">
          <figcaption>
            {metric.label} by {groupLabel.toLowerCase()}
          </figcaption>

          <div
            className="chart-area"
            role="img"
            aria-label={`${metric.label} by ${groupLabel.toLowerCase()}. Switch the view to Table for exact values.`}
          >
            <ResponsiveContainer width="100%" height={320}>
              {isTimeSeries ? (
                <LineChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
                  <CartesianGrid vertical={false} stroke={GRID_COLOR} />
                  <XAxis dataKey="label" {...axisProps} />
                  <YAxis {...axisProps} axisLine={false} tickFormatter={formatCompact} width={56} />
                  <Tooltip content={<ChartTooltip metric={metric} />} />
                  <Line
                    type="monotone"
                    dataKey="value"
                    stroke={SERIES_COLOR}
                    strokeWidth={2}
                    dot={{ r: 4, fill: SERIES_COLOR, stroke: '#ffffff', strokeWidth: 2 }}
                    activeDot={{ r: 6, stroke: '#ffffff', strokeWidth: 2 }}
                    isAnimationActive={false}
                  />
                </LineChart>
              ) : (
                <BarChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
                  <CartesianGrid vertical={false} stroke={GRID_COLOR} />
                  <XAxis dataKey="label" {...axisProps} />
                  <YAxis {...axisProps} axisLine={false} tickFormatter={formatCompact} width={56} />
                  <Tooltip
                    cursor={{ fill: 'rgba(36, 87, 197, 0.06)' }}
                    content={<ChartTooltip metric={metric} />}
                  />
                  <Bar
                    dataKey="value"
                    fill={SERIES_COLOR}
                    radius={[4, 4, 0, 0]}
                    maxBarSize={56}
                    isAnimationActive={false}
                  />
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>
        </figure>
      )}

      {!loading && !error && rows.length > 0 && view === 'table' && (
        <div className="table-wrapper">
          <table className="data-table">
            <thead>
              <tr>
                <th>{groupLabel}</th>
                <th className="numeric">Records</th>
                <th className="numeric">Total</th>
                <th className="numeric">Average</th>
                <th className="numeric">Minimum</th>
                <th className="numeric">Maximum</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.label}>
                  <td>{row.label}</td>
                  <td className="numeric">{formatNumber(row.recordCount, 0)}</td>
                  <td className="numeric">{formatNumber(row.totalValue)}</td>
                  <td className="numeric">{formatNumber(row.averageValue)}</td>
                  <td className="numeric">{formatNumber(row.minimumValue)}</td>
                  <td className="numeric">{formatNumber(row.maximumValue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
