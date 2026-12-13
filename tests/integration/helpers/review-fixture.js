export function boardExample(gm) {
  return gm.evaluate(seedBoard);
}
async function seedBoard() {
  const users = await foundry.documents.User.createDocuments(
    ["Alice", "Sam", "Rowan"].map((name) => ({ name, role: CONST.USER_ROLES.PLAYER })),
  );
  const byName = (records, name) => records.find((row) => row.name === name);
  const [alice, sam, rowan] = ["Alice", "Sam", "Rowan"].map((name) => byName(users, name));
  const actors = await foundry.documents.Actor.createDocuments(
    [
      ["Mira", alice],
      ["Ivo", sam],
      ["Fen", rowan],
      ["Ash", rowan],
      ["Wren", rowan],
    ].map(([name, user]) => ({ name, type: "character", ownership: { [user.id]: 3 } })),
  );
  const items = await foundry.documents.Item.createDocuments([
    { name: "Courier Seal", type: "loot" },
    { name: "Sealed Receipt", type: "loot" },
  ]);
  return {
    pairs: [
      [byName(actors, "Mira").id, alice.id],
      [byName(actors, "Fen").id, rowan.id],
      [byName(actors, "Ash").id, rowan.id],
    ],
    seal: byName(items, "Courier Seal").uuid,
    receipt: byName(items, "Sealed Receipt").uuid,
  };
}
