import { pendingInvoices } from "../transactions/invoices/pending-core.js";
import {
  addressed,
  arrivalGroups,
  receiptTokens,
  reminderArrivals,
  unseenArrival,
} from "./arrival-core.js";

function deliveryReceipts(repository, { userId, current, isGM }) {
  const received = new Set();
  let writes = Promise.resolve();

  function pending(record, saved) {
    const row = unseenArrival(record, userId, received);

    if (!row || saved?.includes?.(row.reminderToken ?? record.arrivalToken)) return [];

    return [{ ...row, receipts: receiptTokens(record, userId) }];
  }

  function acknowledge(tokens) {
    if (isGM || !current()) return;
    for (const token of tokens) received.add(token);
    writes = writes
      .catch(() => {})
      .then(() => {
        if (current()) return repository.saveReceipts([...received]);
      });

    return writes;
  }

  return { received, pending, acknowledge };
}

function catchUp(repository, { userId, current, isGM }, { received, pending }) {
  return async function resume() {
    if (isGM || !current()) return [];

    const rows = await repository.list();

    if (!current()) return [];

    const records = rows
      .map((row) => row.shared || row)
      .filter((record) => addressed(record, userId));
    const saved = repository.receipts();

    if (Array.isArray(saved)) {
      const active = new Set(records.flatMap((record) => receiptTokens(record, userId)));

      for (const token of saved) if (active.has(token)) received.add(token);
    }

    return records.flatMap((record) => pending(record, saved));
  };
}

function linkDestination(repository, { userId, current, isGM }) {
  return async function destination(ids) {
    if (isGM || !current()) return;

    const rows = await repository.list();

    if (!current()) return;

    const row = ids.length === 1 && pendingInvoices(rows, userId).find((row) => row.id === ids[0]);

    if (row && (!row.shared || addressed(row.shared, userId)))
      return { id: row.id, shared: !!row.shared };

    return { unavailable: ids.length === 1 };
  };
}

/** One viewer per session. read() and list() enforce document permissions.
 * A journal event is authenticated separately from the player's saved receipts.
 * Only the originating GM may send chat, never a catch-up scan.
 */
export function createArrivalService(repository) {
  const { id: userId, isGM } = repository.viewer() ?? {};

  function current() {
    const viewer = repository.viewer();

    return !!userId && typeof isGM === "boolean" && viewer?.id === userId && viewer.isGM === isGM;
  }

  const scope = { userId, current, isGM };
  const receipts = deliveryReceipts(repository, scope);

  async function issued(document, creator, { accessChange, reminder } = {}) {
    const authorized = () => current() && repository.isGM(creator) && (!isGM || creator === userId);

    if (!authorized()) return [];

    const record = await repository.read(document);

    if (!record || !authorized()) return [];
    if (isGM) return reminder ? reminderArrivals(record) : arrivalGroups(record);
    if (!addressed(record, userId)) return [];
    if (!record.arrivalToken && !accessChange)
      return arrivalGroups(record).filter((row) => row.recipient === userId);

    return receipts.pending(record, repository.receipts());
  }

  return {
    current,
    isGM,
    issued,
    resume: catchUp(repository, scope, receipts),
    acknowledge: receipts.acknowledge,
    destination: linkDestination(repository, scope),
  };
}
