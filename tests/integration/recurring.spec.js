import { captureUI } from "./helpers/evidence.js";
import { history, seedActor } from "./helpers/invoice.js";
import { createSeries, readInvoices } from "./helpers/issuance.js";
import { openManager } from "./helpers/manager.js";
import { dndBalances, invoicePopup } from "./helpers/payment.js";
import { expect, test } from "./helpers/world.js";

function issue(sheet, seriesId, occurrence) {
  return sheet.evaluate(
    ({ seriesId, occurrence }) =>
      game.modules.get("adventurers-ledger").api.issueOccurrence(seriesId, occurrence),
    { seriesId, occurrence },
  );
}

async function assertHistory(historyPanel) {
  const group = historyPanel.locator(".invoices-history-group").filter({ hasText: "Guild dues" });
  await expect(group.getByRole("heading", { name: "Guild dues", exact: true })).toHaveCount(1);
  await expect(group.locator("[data-invoice-status=paid]")).toHaveCount(1);
  await expect(group.locator("[data-invoice-status=denied]")).toHaveCount(1);
}

async function reopenHistory(payer, testInfo) {
  await payer.reload();
  await payer.waitForFunction(() => game.ready);
  await assertHistory(await history(payer));
  await captureUI(payer, testInfo, "reopened-recurring-history");
}

async function revokeRecipient(gm, { actorId, recipientId }) {
  await gm.evaluate(
    ({ actorId, recipientId }) =>
      game.actors.get(actorId).update({ [`ownership.${recipientId}`]: 0 }),
    { actorId, recipientId },
  );
}

async function settleOccurrences(gm, payer, series) {
  const results = await Promise.all([
    issue(gm, series.id, "guild:1"),
    issue(gm, series.id, "guild:1"),
  ]);
  expect(results.map(({ created }) => created).sort()).toEqual([false, true]);
  expect(results[0].invoiceId).toEqual(results[1].invoiceId);
  const popup = invoicePopup(payer, "Weekly guild dues");
  await popup.getByRole("button", { name: "Pay full balance" }).click();
  await expect
    .poll(async () => (await readInvoices(gm)).map(({ status }) => status))
    .toEqual(["paid"]);
  expect(await issue(gm, series.id, "guild:2")).toMatchObject({ created: true });
  await popup.getByRole("button", { name: "Decline" }).click();
  await expect
    .poll(async () => (await readInvoices(gm)).map(({ status }) => status).sort())
    .toEqual(["denied", "paid"]);
  return results[0].invoiceId;
}

test("INV-R01 recurring invoices replay safely and group independent outcomes in history", async ({
  world,
}, testInfo) => {
  const { gm, open } = world;
  const payer = await open("Payer");
  const { actorId, payerId } = await seedActor(gm);
  const { series, panel } = await createSeries(gm, actorId, "Weekly guild dues", "Guild dues", [
    ["sp", 2],
  ]);
  expect(series).toMatchObject({ days: 2, actorId, recipientId: payerId });
  await expect(panel.getByRole("button", { name: "Set up Calendaria trigger" })).toHaveCount(0);
  expect(
    await payer.evaluate(() => game.modules.get("adventurers-ledger").api.listSeries()),
  ).toEqual([]);
  expect(await issue(payer, series.id, "guild:1")).toEqual({ error: "Forbidden" });
  const invoiceId = await settleOccurrences(gm, payer, series);
  expect(await dndBalances(gm, actorId)).toMatchObject({ gp: 16, sp: 2 });
  await gm.reload();
  await gm.waitForFunction(() => game.ready);
  expect(await issue(gm, series.id, "guild:1")).toEqual({
    invoiceId,
    created: false,
  });
  const manager = await openManager(gm);
  await manager.getByRole("button", { name: "History", exact: true }).click();
  await assertHistory(manager);
  await reopenHistory(payer, testInfo);
  await revokeRecipient(gm, series);
  expect(await issue(gm, series.id, "guild:3")).toEqual({ error: "InvalidRecipient" });
});
