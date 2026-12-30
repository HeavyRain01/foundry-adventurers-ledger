import { tableName } from "../../blocks/table-reference/table-reference.js";
import { effectiveInputs } from "../../../domains/catalog/services/input-overrides-core.js";
import { resolveServiceTerms } from "../../../domains/catalog/services/service-terms-core.js";
import { catalogJournals } from "../../../infrastructure/foundry/catalog/foundry-catalog.js";
import { termColumns } from "../../blocks/revision-history/catalog-term-display.js";
import { translate } from "../../../infrastructure/foundry/client-messages.js";
import { catalogInputs, summaryContext } from "./service-presentation.js";

export async function serviceDetail(entry, entries, children, localTerms) {
  const parent =
    entry.kind === "variant" &&
    entries.find((row) => row.kind === "service" && row.id === entry.serviceId);

  if (!parent && entry.kind !== "service") return null;

  const base = parent || entry;
  const terms = resolveServiceTerms(base.terms, { variantTerms: parent ? entry.terms : undefined });

  return {
    ...summaryContext(base, entries, children),
    parent,
    compactEmpty: !parent && !base.parameters?.length,
    artwork: entry.image || base.image,
    image: entry.image || base.image || "icons/svg/wingfoot.svg",
    journal: catalogJournals().find((row) => row.id === base.journalId),
    description: serviceDescription(terms.source),
    descriptionFormat: terms.source?.format,
    inputs: catalogInputs(effectiveInputs({ service: base, variant: parent && entry })),
    inputsTitle: parent
      ? translate("CatalogInputsFrom", { name: base.name })
      : translate("CatalogInputs"),
    descriptionOverridden: parent && Object.hasOwn(entry.terms ?? {}, "source"),
    columns: await termColumns(terms, parent ? entry.terms : localTerms),
  };
}

function serviceDescription(source) {
  if (source?.type !== "table") return source?.text;

  return tableName(source.tableId) ?? translate("Unavailable");
}
