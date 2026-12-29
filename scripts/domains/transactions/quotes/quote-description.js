import { interpolateDescription } from "../../../core/description.js";

async function collectDraws(catalog, tables, inputs, draws) {
  const rich = [];

  for (const { name, tableId } of tables) {
    const cached = draws?.[name];
    const drawResult =
      draws === undefined
        ? await catalog.roll(tableId, true)
        : cached?.tableId === tableId && cached;
    const text = typeof drawResult === "string" ? drawResult : drawResult?.value;

    if (!text && !drawResult?.html) return null;
    inputs[name] = text ?? "";
    if (drawResult.html) rich.push([name, drawResult]);
  }

  return Object.fromEntries(rich);
}

export function plainDescription(text, inputs, format, allowUnresolved = false) {
  return {
    description: interpolateDescription(text, inputs, format, allowUnresolved),
    descriptionFormat: format,
  };
}

export async function resolveDescription(catalog, source, tables, inputs, draws) {
  const rich = await collectDraws(catalog, tables, inputs, draws);

  if (!rich) return { error: "CatalogTableUnavailable" };

  const generated = source.type === "table" ? await catalog.roll(source.tableId) : source.text;

  if (source.type === "table" && !generated) return { error: "CatalogTableUnavailable" };

  const text = generated ?? "";
  const resolved = catalog.resolveDrawDescription
    ? catalog.resolveDrawDescription(text, inputs, source.format, rich)
    : plainDescription(text, inputs, source.format);

  if (resolved.description === null) return { error: "CatalogInvalidDescription" };

  const inputHtml = Object.fromEntries(
    Object.entries(rich).map(([name, draw]) => [name, draw.html]),
  );

  return { resolved, inputHtml };
}
