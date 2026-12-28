import { currencyPathParts } from "../../domains/currencies/tenders/currency-paths-core.js";

function schemaLabel(field) {
  if (!field.label) return "";

  const localized = game.i18n.localize(field.label);

  return localized === field.label && field.label.includes(".") ? "" : localized;
}

function collectSchema(fields, prefix, item, paths) {
  const { NumberField, StringField, SchemaField, ObjectField } = foundry.data.fields;

  for (const [name, field] of Object.entries(fields)) {
    const path = prefix + "." + name;

    if (!currencyPathParts(path) || field.readonly || field.persisted === false) continue;
    if (field instanceof SchemaField) collectSchema(field.fields, path, item, paths);
    else if (
      field instanceof NumberField ||
      (item && path === "system.quantity" && field instanceof StringField)
    ) {
      if (!paths.get(path)) paths.set(path, schemaLabel(field));
    } else if (field instanceof ObjectField) collectObjectDefaults(field, path, item, paths);
  }
}

function collectObjectDefaults(field, path, item, paths) {
  let initial;

  try {
    initial = field.getInitialValue({});
  } catch {
    // Some defaults require a populated document. Its keys are unknown here.
    return;
  }
  if (!initial || typeof initial !== "object" || Array.isArray(initial)) return;
  if (field instanceof foundry.data.fields.TypedObjectField) {
    const fields = Object.fromEntries(Object.keys(initial).map((key) => [key, field.element]));

    collectSchema(fields, path, item, paths);
  } else collectTemplate(initial, path, item, paths);
}

function collectTemplate(template, prefix, item, paths) {
  for (const [name, initial] of Object.entries(template ?? {})) {
    const path = prefix + "." + name;

    if (!currencyPathParts(path)) continue;
    if (initial && typeof initial === "object" && !Array.isArray(initial))
      collectTemplate(initial, path, item, paths);
    else if (
      typeof initial === "number" ||
      (item && path === "system.quantity" && typeof initial === "string" && /^\d+$/.test(initial))
    ) {
      if (!paths.has(path)) paths.set(path, "");
    }
  }
}

export function currencyPropertyPaths(documentName, sourceType) {
  const models = CONFIG[documentName].dataModels ?? {};
  const templates = game.model?.[documentName] ?? {};
  const types = sourceType
    ? [sourceType]
    : new Set([...Object.keys(models), ...Object.keys(templates)]);
  const paths = new Map();

  for (const type of types) {
    const fields = models[type]?.schema?.fields;

    if (fields && Object.keys(fields).length)
      collectSchema(fields, "system", documentName === "Item", paths);
    else collectTemplate(templates[type], "system", documentName === "Item", paths);
  }

  return [...paths]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([path, label]) => ({ path, label }));
}

export function pathLookupId() {
  return "currency-path-" + foundry.utils.randomID();
}

export function pathLocale() {
  return game.i18n.lang;
}
