import {
  allEntries,
  historyHeader,
  historySelection,
  visibleHistory,
} from "./history-model-core.js";

const signatures = new WeakMap();
const VIEWER_CHANGED = "History viewer changed";

function historyQuery(source, current, calendar) {
  const check = () => {
    if (!current()) throw Error(VIEWER_CHANGED);
  };
  const header = historyHeader(source);
  const query = {
    current,
    header,
    unchanged: (previous) => signatures.get(previous) === signatures.get(query),
    invoice(invoiceId) {
      check();

      return source.invoices.find((invoice) => invoice.id === invoiceId);
    },
    entry(entryId) {
      check();

      return allEntries(source).find((row) => row.id === entryId);
    },
    page(selection, provider) {
      check();

      return historySelection(source, selection, provider, calendar);
    },
  };

  signatures.set(query, JSON.stringify([source.invoices, source.records]));

  return query;
}

/**
 * Load an isolated, read-only History or Pending query. The repository supplies
 * viewer() as {id, isGM}, list() as accessible invoices and roster() as GM
 * series and batches. The calendar resolves saved identities for grouping.
 * Check current() after asynchronous presentation work. A filter never grants
 * access. The query expires on role or identity changes.
 */
export function createHistoryService(repository, calendar) {
  async function visible(pending) {
    const { id: userId, isGM } = repository.viewer() ?? {};
    const current = () => {
      const viewer = repository.viewer();

      return Boolean(userId && viewer?.id === userId && viewer.isGM === isGM);
    };

    if (typeof userId !== "string" || typeof isGM !== "boolean" || !current())
      throw Error("History viewer unavailable");

    const rows = await repository.list();

    if (!current()) throw Error(VIEWER_CHANGED);

    const invoices = visibleHistory(rows, { id: userId, isGM }, pending);

    return { current, invoices, isGM };
  }

  async function load(pending = false) {
    const { current, invoices, isGM } = await visible(pending);

    if (!current()) throw Error(VIEWER_CHANGED);

    const records = isGM && !pending ? await repository.roster() : [];

    if (!current()) throw Error(VIEWER_CHANGED);

    return historyQuery({ invoices, records, isGM, pending }, current, calendar);
  }

  async function canOpen(invoiceId, batch) {
    const { current, invoices, isGM } = await visible(false);
    const permitted = batch ? isGM : invoices.some((invoice) => invoice.id === invoiceId);

    return permitted && current() ? current : null;
  }

  return { load, canOpen };
}
