import { seedActor } from "./helpers/invoice.js";
import { invoicePopup } from "./helpers/payment.js";
import { expect, test } from "./helpers/world.js";

async function sendLoot({ actorId, payerId }) {
  const root = "/modules/adventurers-ledger/scripts/";
  const { createRepository } = await import(root + "runtime/invoice-repository.js");
  const { createVault } = await import(root + "invoices/invoice-vault.js");
  const { createInvoiceService } = await import(root + "invoices/invoice-service.js");
  const service = createInvoiceService(createRepository(createVault(), () => undefined));
  const items = await foundry.documents.Item.createDocuments(
    ["Amber bead", "Jade ring"].map((name) => ({ name, type: "loot" })),
  );
  const table = await foundry.documents.RollTable.create({
    name: "Amber cache",
    formula: "1d1",
    results: items.map((item) => ({ type: "document", documentUuid: item.uuid, range: [1, 1] })),
  });
  const details = {
    actorId,
    recipientId: payerId,
    description: "Sealed treasure",
    selections: [],
    rewardSelections: [{ lootTableUuid: table.uuid, amount: 2 }],
  };
  const { snapshot } = await service.preview(details);
  const error = await service.issue(details, snapshot);
  await table.delete();
  for (const item of items) await item.delete();
  return { error, preview: snapshot.rewards[0].kind };
}

test("Item loot survives removing the source and grants on acceptance", async ({ world }) => {
  const seed = await seedActor(world.gm);
  const player = await world.open("Payer");
  const quantity = () =>
    world.gm.evaluate((id) => {
      const items = game.actors
        .get(id)
        .items.filter((entry) => ["Amber bead", "Jade ring"].includes(entry.name));
      return items.map((entry) => [entry.name, entry.system.quantity]).sort();
    }, seed.actorId);
  expect(await world.gm.evaluate(sendLoot, seed)).toEqual({ error: null, preview: "loot" });
  expect(await quantity()).toEqual([]);
  const popup = invoicePopup(player, "Sealed treasure");
  await popup.getByRole("button", { name: "Accept rewards" }).click();
  await expect.poll(quantity).toEqual([
    ["Amber bead", 2],
    ["Jade ring", 2],
  ]);
});
