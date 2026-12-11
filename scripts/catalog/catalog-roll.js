import { tableResult } from "../foundry/table-description.js";
export async function roll(tableId, formatted = false) {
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
