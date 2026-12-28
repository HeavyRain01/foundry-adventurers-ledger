export async function historyDocument(uuid) {
  const document = await foundry.utils.fromUuid(uuid).catch(() => null);
  const allowed = game.user.isGM || (document?.documentName === "Actor" && document.isOwner);

  return allowed && document?.sheet && document.visible !== false ? document : null;
}

export async function tenderDocument(uuid) {
  const doc = await foundry.utils.fromUuid(uuid).catch(() => null);

  if (!["Item", "ActiveEffect"].includes(doc?.documentName) || !doc.sheet || doc.visible === false)
    return null;

  return game.user.isGM || doc.testUserPermission(game.user, "OBSERVER") ? doc : null;
}
