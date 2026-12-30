import { capturePane } from "../helpers/history-pane.js";
import { history, seedActor } from "../helpers/invoice.js";
import { expect, test } from "../helpers/world.js";

async function seedPartialGroups({ actorId, payerId }) {
  const { createVault } = await import(
    "/modules/adventurers-ledger/scripts/infrastructure/persistence/invoice-vault.js"
  );
  const { saveInvoice } = await import(
    "/modules/adventurers-ledger/scripts/infrastructure/persistence/foundry-invoices.js"
  );
  const vault = createVault();

  for (const kind of ["batch", "series"]) {
    const snapshot = {
      version: 7,
      actorId,
      actorName: "Cora",
      recipientId: payerId,
      recipientName: "Payer",
      rewardRelease: "onFulfillment",
      title: "Caravan permits",
      description: "Permit fee",
      lines: [{ kind: "actor", path: "system.currency.gp", label: "Gold", amount: 6 }],
      [kind]: { id: kind, name: "Weekly stabling", occurrence: "week-2" },
    };
    const invoice = { snapshot, status: "partial", contributions: [{ amounts: [3] }] };

    await saveInvoice(snapshot.title, await vault.encode(invoice));
  }
}

test("Partially paid keeps mass and recurring History cards styled", async ({ world }, info) => {
  const { gm } = world;

  await gm.evaluate(seedPartialGroups, await seedActor(gm));

  const panel = await history(gm);

  await panel.getByLabel("Sort by").selectOption("real");
  await panel.getByRole("combobox", { name: "Status" }).selectOption("partial");

  const cards = panel.locator(".invoices-history-record-card");

  await expect(cards).toHaveCount(2);
  await expect(cards.filter({ hasText: "Recurring" })).toHaveCount(1);
  await expect(cards.filter({ hasText: "Mass" })).toHaveCount(1);
  await capturePane(panel, 828, info, "partially-paid-groups-828");
  await capturePane(panel, 412, info, "partially-paid-groups-412");
});
