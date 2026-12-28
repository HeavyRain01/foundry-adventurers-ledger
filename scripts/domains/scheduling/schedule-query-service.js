import { sharedSchedules } from "./series-summary.js";

/** Only a GM may inspect the schedule grid. Co-GMs may read it without
 * becoming the issuing GM. A result expires when its viewer changes.
 */
export function createScheduleQuery(repository, listShared, listInvoices) {
  function viewer() {
    return repository.isGM() ? repository.currentUserId() : null;
  }

  async function load(seriesId, includeHistory = true) {
    const owner = viewer();
    const current = () => !!owner && owner === viewer();

    if (!current()) return null;

    const series = await repository.list();

    if (!current()) return null;

    const shared = await listShared();

    if (!current()) return null;

    const records = [...series, ...sharedSchedules(shared)];
    const record = records.find((row) => row.id === seriesId);
    const invoices = record && includeHistory ? await listInvoices() : [];

    return current() ? { records, record, invoices, current } : null;
  }

  return { load, viewer };
}
