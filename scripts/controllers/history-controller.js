async function present(view, query, changed, restore, active) {
  if (!active() || !query.current()) return false;
  try {
    const content = await view.prepare(query, changed);

    if (!active() || !query.current()) return false;
    view.present(content, query, restore);

    return true;
  } catch (error) {
    if (!active() || !query.current()) return false;
    throw error;
  }
}

async function deliveryResult(issue, entryId) {
  try {
    return await issue(entryId);
  } catch {
    return { error: "HistoryRetryUnconfirmed" };
  }
}

function retryDelivery(state, view, issue, render) {
  const pending = new Set();

  return async (entryId, feedback, restore) => {
    const source = state.shown;
    const valid = () => source?.current() && view.active() && view.selection() === entryId;

    if (!entryId || !valid() || !source.header.isGM || pending.has(entryId)) return false;
    pending.add(entryId);
    try {
      const outcome = await deliveryResult(issue, entryId);

      if (!valid()) return false;
      feedback(outcome);

      return await render(restore, true);
    } finally {
      pending.delete(entryId);
    }
  };
}

/**
 * One controller per host. Filters and navigation reuse its scoped query,
 * including a refresh in flight. Only the latest request may update the
 * view or restore focus. Polling leaves an unchanged, idle host alone.
 */
export function createHistoryController(service, view, pending, initial, issue) {
  const state = { read: null, shown: initial, revision: 0, busy: false };

  async function render(restore, reload = false, poll = false) {
    if (!view.active()) return false;

    const request = ++state.revision;
    const active = () => request === state.revision && view.active();
    const compare = poll && !state.busy;

    state.busy = true;
    try {
      if (reload || (!state.read && !state.shown?.current())) state.read = service.load(pending);

      const query = await (state.read ?? state.shown);

      if (!active() || !query.current()) return false;
      if (compare && state.shown?.current() && query.unchanged(state.shown)) return false;

      if (!(await present(view, query, query !== state.shown, restore, active))) return false;
      state.shown = query;

      return true;
    } catch (error) {
      if (!active()) return false;
      throw error;
    } finally {
      if (request === state.revision) Object.assign(state, { busy: false, read: null });
    }
  }

  const retry = retryDelivery(state, view, issue, render);

  return { render, retry, refresh: (restore, poll) => render(restore, true, poll) };
}
