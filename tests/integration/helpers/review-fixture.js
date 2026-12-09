export async function boardExample(gm) {
  return gm.evaluate(async () => {
    const [alice, sam, rowan] = await foundry.documents.User.createDocuments(
      ["Alice", "Sam", "Rowan"].map((name) => ({ name, role: CONST.USER_ROLES.PLAYER })),
    );
    const actors = await foundry.documents.Actor.createDocuments(
      [
        ["Mira", alice],
        ["Ivo", sam],
        ["Fen", rowan],
        ["Ash", rowan],
        ["Wren", rowan],
      ].map(([name, user]) => ({ name, type: "character", ownership: { [user.id]: 3 } })),
    );
    const [seal, receipt] = await foundry.documents.Item.createDocuments([
      { name: "Courier Seal", type: "loot" },
      { name: "Sealed Receipt", type: "loot" },
    ]);
    return {
      pairs: [
        [actors[0].id, alice.id],
        [actors[2].id, rowan.id],
        [actors[3].id, rowan.id],
      ],
      seal: seal.uuid,
      receipt: receipt.uuid,
    };
  });
}
