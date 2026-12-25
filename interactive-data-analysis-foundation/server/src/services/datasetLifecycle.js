// Dataset lifecycle (business rules).
//
//   pending ──> processing ──> ready      (terminal)
//                   │
//                   └────────> failed ──> pending   (retry)
//
// Records can only be loaded while a dataset is pending. A dataset cannot leave
// "pending" while it is empty, and a dataset that is "ready" always has a
// recordCount equal to its real number of rows. The routes check these rules
// on the server; the status change itself is a conditional UPDATE so that two
// concurrent requests cannot both apply a transition from the same state.

export const DATASET_STATUSES = ['pending', 'processing', 'ready', 'failed'];

const TRANSITIONS = {
  pending: ['processing'],
  processing: ['ready', 'failed'],
  ready: [],
  failed: ['pending'],
};

export function allowedTransitions(status) {
  return [...(TRANSITIONS[status] ?? [])];
}

export function canTransition(from, to) {
  return allowedTransitions(from).includes(to);
}

// Records can be added only before processing starts.
export function canLoadRecords(status) {
  return status === 'pending';
}

// A dataset that is being processed must not disappear underneath the job.
export function canDelete(status) {
  return status !== 'processing';
}

// Writes to one dataset (loading records, changing state) run one after another
// inside this process. The server is a single Node process with one SQLite file,
// so this is enough; several processes would need database-level locking.
const queues = new Map();

export function withDatasetLock(datasetId, task) {
  const previous = queues.get(datasetId) ?? Promise.resolve();
  const run = previous.then(task, task);
  const tail = run.catch(() => {});

  queues.set(datasetId, tail);
  tail.then(() => {
    if (queues.get(datasetId) === tail) queues.delete(datasetId);
  });

  return run;
}
