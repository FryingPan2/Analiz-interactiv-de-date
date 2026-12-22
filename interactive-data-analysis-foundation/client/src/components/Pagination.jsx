import { PAGE_SIZES } from '../api/datasets.js';
import { pageRange } from '../utils/format.js';

export default function Pagination({
  page,
  limit,
  total,
  totalPages,
  disabled,
  onPageChange,
  onLimitChange,
}) {
  const { from, to } = pageRange(page, limit, total);

  return (
    <div className="pagination">
      <span>
        {from.toLocaleString('en-US')}–{to.toLocaleString('en-US')} of{' '}
        {total.toLocaleString('en-US')}
      </span>

      <div className="pagination-controls">
        <button
          type="button"
          onClick={() => onPageChange(1)}
          disabled={disabled || page <= 1}
        >
          « First
        </button>
        <button
          type="button"
          onClick={() => onPageChange(page - 1)}
          disabled={disabled || page <= 1}
        >
          ‹ Previous
        </button>
        <span>
          Page {page.toLocaleString('en-US')} of{' '}
          {Math.max(totalPages, 1).toLocaleString('en-US')}
        </span>
        <button
          type="button"
          onClick={() => onPageChange(page + 1)}
          disabled={disabled || page >= totalPages}
        >
          Next ›
        </button>
        <button
          type="button"
          onClick={() => onPageChange(totalPages)}
          disabled={disabled || page >= totalPages}
        >
          Last »
        </button>
      </div>

      <label>
        Rows per page{' '}
        <select
          value={limit}
          onChange={(event) => onLimitChange(Number(event.target.value))}
          disabled={disabled}
        >
          {PAGE_SIZES.map((size) => (
            <option key={size} value={size}>
              {size}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
