import { tableResult } from "../foundry/table-description.js";
import { catalogCurrencyChoices, configuredCurrencies } from "../invoices/currency-setting.js";
import { withCategoryColor } from "../core/category-color.js";
import { categoryManagement } from "./foundry-categories.js";
import { MODULE_ID } from "../core/identity.js";
import { tenderKey } from "../invoices/tender-core.js";
import { invoiceJournalFolder, isGmJournal } from "../journals/foundry-journals.js";
import {
  CATALOG_FLAG,
  catalogFolderRole,
  storedCatalogEntry,
} from "../journals/journal-records-core.js";
import { catalogRelations, relatedPair, singleCategory } from "./catalog-core.js";
import { catalogRecords, placeRemoval, serviceVariations } from "./catalog-records-core.js";
import { pairDocumentId, writeCatalogRecord } from "./foundry-catalog-records.js";
import { placeLinkUpdate, saveInlinePlaceRelation } from "./foundry-place-links.js";
import { relatedRemoval } from "./related-removal-core.js";
import { serviceRemoval } from "./service-removal-core.js";

function readEntry(document) {
  const entry = storedCatalogEntry(document.getFlag(MODULE_ID, CATALOG_FLAG));
  if (
    !entry ||
    !isGmJournal(document) ||
    document.ownership.default !== CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE
  )
    return null;
  return { ...singleCategory(entry), id: document.id };
}

function rawEntries() {
  return game.user.isGM ? game.journal.contents.map(readEntry).filter(Boolean) : [];
}

function list() {
  return catalogRecords(rawEntries());
}

export function catalogTenders() {
  return new Map(configuredCurrencies().map((tender) => [tenderKey(tender), tender]));
}

function inlineFields(entry, previous, entries, draft) {
  if (entry.kind === "place") {
    if (draft) return placeLinkUpdate(entries, previous, draft);
    return previous?.links ? { links: previous.links } : {};
  }
  if (draft && !variationDraftIsCurrent(entries, previous, draft))
    return { error: "CatalogEditChanged" };
  if (draft) return { variations: draft.next.map(storedVariation) };
  return previous?.variations ? { variations: previous.variations } : {};
}

async function save(entry, previous, recordName, draft, saved) {
  if (!game.user.isGM) return "Forbidden";
  const folder = await invoiceJournalFolder(catalogFolderRole(entry.kind));
  const pair = relatedPair(entry);
  const pairId = pair ? await pairDocumentId(pair) : null;
  const entries = list();
  entry = withCategoryColor(entry, previous, entries);
  if (!catalogRelations(entries, entry)) return "CatalogInvalidRelation";
  if (pair) {
    const inlineSave = saveInlinePlaceRelation(entries, entry, previous, (place, links) =>
      save(place, place, recordName, links),
    );
    if (inlineSave !== undefined) return inlineSave;
  }
  const document = previous && game.journal.get(previous.id);
  if (previous && (!document || JSON.stringify(readEntry(document)) !== JSON.stringify(previous)))
    return "CatalogEditChanged";
  const inline = inlineFields(entry, previous, entries, draft);
  if (inline.error) return inline.error;
  return writeCatalogRecord(
    document,
    { ...singleCategory(entry), ...inline },
    recordName,
    pairId,
    folder,
    saved,
  );
}

const sameRecords = (first, second) => JSON.stringify(first) === JSON.stringify(second);

function storedVariation({ id: variationId, name, image, terms }) {
  return { id: variationId ?? foundry.utils.randomID(), name, image, terms };
}

function variationDraftIsCurrent(entries, previous, { original }) {
  return sameRecords(serviceVariations(entries, previous?.id), original);
}

function saveCatalogEntry(entry, previous, recordName, draft) {
  if (entry.kind !== "variant") return save(entry, previous, recordName, draft);
  const entries = list();
  const service = entries.find(
    (record) => record.kind === "service" && record.id === entry.serviceId,
  );
  if (!service?.variations) return save(entry, previous, recordName);
  const original = serviceVariations(entries, service.id);
  if (previous && !original.some((variation) => sameRecords(variation, previous)))
    return "CatalogEditChanged";
  const next = previous
    ? original.map((variation) =>
        variation.id === previous.id ? { ...entry, id: previous.id } : variation,
      )
    : [...original, entry];
  return save(service, service, recordName, { original, next });
}

export function catalogJournals() {
  return game.journal.filter(
    (journal) => !Object.hasOwn(journal.flags, MODULE_ID) && journal.visible,
  );
}

export function openPlaceJournal(journalId) {
  const journal = catalogJournals().find((entry) => entry.id === journalId);
  return journal?.sheet.render({ force: true });
}

async function deleteRecords(entries) {
  if (!entries.length) return true;
  const entryIds = entries.map((entry) => entry.id);
  try {
    await foundry.documents.JournalEntry.deleteDocuments(entryIds);
  } catch (error) {
    console.error(MODULE_ID, error);
  }
  return entryIds.every((entryId) => !game.journal.has(entryId));
}

function servicePlan(serviceId) {
  const raw = rawEntries();
  const effective = catalogRecords(raw);
  const variants = serviceVariations(effective, serviceId).filter(
    (variation) => !raw.some((entry) => entry.id === variation.id),
  );
  return serviceRemoval([...raw, ...variants], serviceId);
}

async function deleteCatalog(confirmed, root, current) {
  if (!game.user.isGM) return "Forbidden";
  const isCurrent = (expected) => sameRecords(current(root.id), expected);
  if (!isCurrent(confirmed)) return "CatalogDeleteChanged";
  const { variants = [], attachments, overrides } = confirmed;
  const documents = [root, ...variants, ...attachments, ...overrides].filter((entry) =>
    game.journal.has(entry.id),
  );
  if (documents.some((entry) => !game.journal.get(entry.id)?.canUserModify(game.user, "delete")))
    return "Forbidden";
  const withoutOverrides = { ...confirmed, overrides: [] };
  // Foundry pre-delete hooks can veto individual records in a bulk request.
  if (!(await deleteRecords(overrides))) return "CatalogDeleteFailed";
  if (!isCurrent(withoutOverrides)) return "CatalogDeleteChanged";
  if (
    !(await deleteRecords([
      ...variants.filter((entry) => game.journal.has(entry.id)),
      ...attachments,
    ]))
  )
    return "CatalogDeleteFailed";
  const remaining = { ...withoutOverrides, attachments: [] };
  if (confirmed.variants) remaining.variants = serviceVariations(catalogRecords([root]), root.id);
  if (!isCurrent(remaining)) return "CatalogDeleteChanged";
  return (await deleteRecords([root])) ? null : "CatalogDeleteFailed";
}

function deleteRelated(confirmed, recordName) {
  if (!game.user.isGM) return "Forbidden";
  const current = relatedRemoval(list(), confirmed.entry.id);
  if (!sameRecords(current, confirmed)) return "CatalogRemoveChanged";
  const { owner, draft } = current;
  if (!game.journal.get(owner.id)?.canUserModify(game.user, "update")) return "Forbidden";
  return save(owner, owner, recordName, draft);
}

async function roll(tableId, formatted = false) {
  if (!game.user.isGM) return null;
  try {
    const table = tableId.startsWith("Compendium.")
      ? await foundry.utils.fromUuid(tableId)
      : game.tables.get(tableId);
    if (!table?.visible || table.documentName !== "RollTable") return null;
    const { results } = await table.roll({ normalize: false });
    if (formatted) return tableResult(results);
    return results
      .map((tableResult) => {
        if (tableResult.type !== "text") return tableResult.name;
        const html = new DOMParser().parseFromString(tableResult.description ?? "", "text/html");
        return html.body.textContent.trim() || tableResult.name;
      })
      .filter(Boolean)
      .join("\n");
  } catch {
    return null;
  }
}

export function createFoundryCatalog(recordName) {
  return {
    list,
    ...categoryManagement(
      list,
      (entry, previous, saved) => save(entry, previous, recordName, undefined, saved),
      deleteRecords,
    ),
    save: (entry, previous, draft) => saveCatalogEntry(entry, previous, recordName, draft),
    serviceRemoval: servicePlan,
    placeRemoval: (entryId) => placeRemoval(rawEntries(), entryId),
    deleteService: (plan) => deleteCatalog(plan, plan.service, servicePlan),
    deletePlace: (plan) =>
      deleteCatalog(plan, plan.place, (entryId) => placeRemoval(rawEntries(), entryId)),
    relatedRemoval: (entryId) => relatedRemoval(list(), entryId),
    deleteRelated: (plan) => deleteRelated(plan, recordName),
    roll,
    tenders: catalogCurrencyChoices,
  };
}
