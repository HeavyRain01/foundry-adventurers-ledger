import { sharedMovements } from "../../../invoices/shared-reports-core.js";
import { participantColors } from "./statistics-colors-core.js";
import { statisticsReport } from "./statistics-report-core.js";

const VIEWER_CHANGED = "Statistics viewer changed";

function visibleMovements(invoices, { id: userId, isGM }) {
  return invoices.flatMap((invoice) => {
    if (invoice.shared) return sharedMovements({ ...invoice, viewer: isGM ? null : userId });

    return isGM || invoice.snapshot.recipientId === userId ? [invoice] : [];
  });
}

function catalogReferences(entries) {
  return new Map(entries.map(({ id: entryId, image, color }) => [entryId, { image, color }]));
}

/**
 * Load one permission-scoped report per host. The repository supplies the current
 * viewer, invoice list, GM catalog and current presentation settings. Only the
 * query can see source records. Filters never supply authority or trigger writes.
 * @param {{viewer: Function, list: Function, catalog: Function, settings: Function}} repository
 *   viewer() returns {id, isGM}. list() resolves to accessible invoice records.
 *   catalog() supplies GM entries. settings() supplies clock, currency, preference and locale.
 * @returns {{load: Function}} load() resolves to {current, report} or rejects on read
 *   failure or a viewer change. report(filters) rechecks the viewer on every use.
 */
export function createStatisticsService(repository) {
  async function load() {
    const { id: userId, isGM } = repository.viewer();
    const current = () => {
      const viewer = repository.viewer();

      return Boolean(userId && viewer.id === userId && viewer.isGM === isGM);
    };

    if (typeof isGM !== "boolean" || !current()) throw Error("Statistics viewer unavailable");

    const invoices = await repository.list();

    if (!current()) throw Error(VIEWER_CHANGED);

    const visible = visibleMovements(invoices, { id: userId, isGM });
    const roster = {
      isGM,
      visible,
      colors: participantColors(visible),
      catalog: catalogReferences(isGM ? repository.catalog() : []),
    };

    function report(filters) {
      if (!current()) throw Error(VIEWER_CHANGED);

      return statisticsReport(roster, filters, repository.settings());
    }

    return { current, report };
  }

  return { load };
}
