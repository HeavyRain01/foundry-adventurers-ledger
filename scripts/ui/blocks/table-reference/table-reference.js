export function tableName(tableId) {
  if (!tableId?.startsWith("Compendium.")) {
    const table = game.tables.get(tableId);

    return table?.visible ? table.name : undefined;
  }

  const [packId, documentId] = tableId.slice("Compendium.".length).split(".RollTable.");
  const pack = game.packs.get(packId);

  if (pack?.documentName !== "RollTable" || !pack.visible) return;

  return pack.index.get(documentId)?.name;
}
