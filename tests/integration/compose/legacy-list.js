import { expect } from "@playwright/test";

export async function seedLegacyList(host) {
  const listId = await host.locator("[data-saved-list]").inputValue();
  const saved = () =>
    host
      .page()
      .evaluate(
        (id) => game.journal.get(id).getFlag("adventurers-ledger", "recipientList"),
        listId,
      );
  expect(await saved()).not.toHaveProperty("versions");
  await host.page().evaluate(
    (id) =>
      game.journal
        .get(id)
        .setFlag("adventurers-ledger", "recipientList.versions", [
          { number: 1, fields: { name: "Old" } },
        ])
        .then(() => true),
    listId,
  );
  expect(await saved()).toHaveProperty("versions");
  return saved;
}
