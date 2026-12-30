import { translate } from "../../../infrastructure/foundry/client-messages.js";
import { changedLines } from "./revision-lines-core.js";

const captions = {
  journalId: "CategoryJournalLabel",
  formula: "RollFormula",
  options: "CatalogChoice",
  kind: "CurrencyStorage",
  color: "CategoryColor",
  icon: "CurrencyIcon",

  serviceId: "CatalogService",
  placeId: "CatalogPlace",
  variantId: "CatalogVariant",
  attachmentId: "CatalogAttachment",
  tableId: "CatalogTable",
  path: "CurrencyActorPath",
  name: "CatalogName",
  list: "RecipientList",
  recipients: "ScheduleRecipients",
  cadence: "InvoiceInterval",
  next: "ScheduleNext",
  installments: "Installments",
  service: "HistorySourceField",
  place: "CatalogPlace",
  variant: "CatalogVariant",
  category: "CatalogCategory",
  image: "CatalogServiceImage",
  categoryId: "CatalogCategory",
  description: "Description",
  parameters: "CatalogInputs",
  variations: "ServiceVariations",
  links: "PlaceServices",
  price: "CatalogPrice",
  rewards: "Rewards",
  source: "Description",
  inputs: "CatalogInputs",
};

function unpack(fields = {}) {
  const { terms, ...other } = fields ?? {};

  return { ...other, ...terms };
}

function title(key) {
  if (key === "label") return translate("CatalogName");

  return Object.hasOwn(captions, key)
    ? translate(captions[key])
    : key.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (letter) => letter.toUpperCase());
}

function documentCell(uuid) {
  return uuid ? { description: true, text: "@UUID[" + uuid + "]" } : {};
}

function descriptionCell(source) {
  if (source?.tableId) return tableCell(source.tableId);

  return { description: Boolean(source?.text), text: source?.text, format: source?.format };
}

function tableCell(tableId) {
  return documentCell(tableId && (tableId.includes(".") ? tableId : "RollTable." + tableId));
}

function valueCell(key, fieldValue, fields) {
  if (fieldValue == null || fieldValue === "") return {};
  if (key === "description")
    return descriptionCell({ text: fieldValue, format: fields.descriptionFormat });
  if (key === "source" && typeof fieldValue === "object") return descriptionCell(fieldValue);
  if (key === "tableId") return tableCell(fieldValue);
  if (key === "journalId") return documentCell("JournalEntry." + fieldValue);
  if (["image", "img", "icon"].includes(key)) return { artwork: fieldValue };
  if (key === "color" && /^#[a-f0-9]{6}$/i.test(fieldValue))
    return { color: fieldValue, text: fieldValue };
  if (key === "value" && fields.type === "source") return documentCell(fieldValue);
  if (["serviceId", "placeId", "categoryId", "variantId", "attachmentId"].includes(key)) {
    return { reference: fieldValue };
  }
  if (key === "type") {
    const types = {
      text: "CatalogText",
      number: "CatalogNumber",
      choice: "CatalogChoice",
      item: "CatalogItem",
      rollTable: "CatalogTable",
      inlineRoll: "InlineRoll",
    };

    if (Object.hasOwn(types, fieldValue)) return { text: translate(types[fieldValue]) };
  }
  if (typeof fieldValue === "boolean")
    return { text: translate(fieldValue ? "RevisionYes" : "RevisionNo") };

  return { text: String(fieldValue) };
}

function arrayRows(key, name, left, right) {
  return changedLines(left ?? [], right ?? []).flatMap((pair) => {
    if (key === "price" || key === "rewards")
      return [{ name, cells: pair.map((line) => (line ? { rows: [line] } : {})) }];

    const entry = pair[1] ?? pair[0];

    if (entry && typeof entry === "object") {
      const prefix = [name, entry.name ?? entry.label].filter(Boolean).join(" · ");

      return changedFields(unpack(pair[0]), unpack(pair[1]), prefix + " · ");
    }

    return [{ name, cells: pair.map((fieldValue) => valueCell(key, fieldValue, {})) }];
  });
}

function fieldRows(key, name, before, after) {
  const left = before[key],
    right = after[key];

  if (Array.isArray(left) || Array.isArray(right)) return arrayRows(key, name, left, right);
  if (
    key !== "source" &&
    [left, right].some((fieldValue) => fieldValue && typeof fieldValue === "object")
  )
    return changedFields(unpack(left), unpack(right), name + " · ");

  return [{ name, cells: [valueCell(key, left, before), valueCell(key, right, after)] }];
}

function changedFields(before, after, prefix = "") {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  const rows = [];

  for (const key of keys) {
    if (key === "descriptionFormat" || key === "id") continue;

    const formatChanged =
      key === "description" && before.descriptionFormat !== after.descriptionFormat;

    if (!formatChanged && JSON.stringify(before[key]) === JSON.stringify(after[key])) continue;
    rows.push(...fieldRows(key, prefix + title(key), before, after));
  }

  return rows;
}

export function revisionFields(fields, previous) {
  return previous ? changedFields(unpack(previous), unpack(fields)) : [];
}
