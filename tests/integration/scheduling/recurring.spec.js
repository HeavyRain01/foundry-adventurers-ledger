import { capturePane } from "../helpers/history-pane.js";
import { captureUI } from "../helpers/evidence.js";
import { reloadWhisperHistory } from "../helpers/response-comments.js";
import { history, seedActor } from "../helpers/invoice.js";
import { createSeries, readInvoices } from "../helpers/issuance.js";
import { openManager } from "../helpers/manager.js";
import { dndBalances, invoicePopup } from "../helpers/payment.js";
import { expect, test } from "../helpers/world.js";

function issue(sheet, seriesId, occurrence) {
  return sheet.evaluate(
    ({ seriesId, occurrence }) =>
      game.modules.get("adventurers-ledger").api.issueOccurrence(seriesId, occurrence),
    { seriesId, occurrence },
  );
}

async function assertHistory(historyPanel, info, role) {
  const cards = historyPanel.locator(".invoices-history-record-card");

  await expect(cards).toHaveCount(2);

  const declined = cards.filter({ hasText: "Declined" }).locator("[data-history-open]");

  for (const width of [412, 828])
    await capturePane(historyPanel, width, info, role + "-grid-" + width);
  await declined.press("Space");
  await expect(historyPanel.getByRole("heading", { name: "Previous transactions" })).toHaveCount(0);
  await expect(historyPanel.locator('[data-history-link^="series:"]')).toHaveCount(
    role === "gm" ? 1 : 0,
  );
  for (const width of [412, 828])
    await capturePane(historyPanel, width, info, role + "-detail-" + width);
  await historyPanel.locator("[data-card-collection]").press("Enter");
  await expect(declined).toBeFocused();
}

async function reopenHistory(payer, testInfo) {
  await payer.reload();
  await payer.waitForFunction(() => game.ready);
  await assertHistory(await history(payer), testInfo, "player");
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

  await expect(popup.getByText("Not scheduled", { exact: true })).toBeVisible();
  await popup.getByRole("button", { name: "Pay full balance" }).click();
  await expect
    .poll(async () => (await readInvoices(gm)).map(({ status }) => status))
    .toEqual(["paid"]);

  const second = await issue(gm, series.id, "guild:2");

  expect(second.created).toBe(true);

  const next = payer.locator(`#adventurers-ledger-invoice-${second.invoiceId}`);

  await next.getByLabel(/Comment/).fill("Returning tomorrow.");
  await next.getByRole("button", { name: "Decline" }).click();
  await expect
    .poll(async () => (await readInvoices(gm)).map(({ status }) => status).sort())
    .toEqual(["denied", "paid"]);

  return results[0].invoiceId;
}

async function verifyFirstIssue(gm) {
  const panel = await history(gm);

  await panel.getByLabel("Sort by").selectOption("real");

  const scheduled = panel.locator(".invoices-history-record-card");

  await expect(scheduled).toHaveCount(0);
}

async function legacySeries(gm, actorId) {
  const { series: scheduled } = await createSeries(gm, actorId, "Weekly guild dues", "Guild dues", [
    ["sp", 2],
  ]);

  // Exercise the public replay API with a record in the original manual-series format.
  return gm.evaluate(async (id) => {
    const { createVault } = await import(
      "/modules/adventurers-ledger/scripts/infrastructure/persistence/invoice-vault.js"
    );
    const { issuanceRecords } = await import(
      "/modules/adventurers-ledger/scripts/infrastructure/persistence/foundry-issuance.js"
    );
    const records = issuanceRecords(createVault());
    const { version, quote, recipients, name } = await records.get("series", id);

    await records.reseal("series", { id, version, quote, recipients, name, days: 2 });

    return (await game.modules.get("adventurers-ledger").api.listSeries()).find(
      (series) => series.id === id,
    );
  }, scheduled.id);
}

test("INV-R01 recurring invoices replay safely and group independent outcomes in history", async ({
  world,
}, testInfo) => {
  const { gm, open } = world;
  const payer = await open("Payer");
  const { actorId, payerId } = await seedActor(gm);
  const series = await legacySeries(gm, actorId);

  expect(series).toMatchObject({ days: 2, actorId, recipientId: payerId });
  expect(
    await payer.evaluate(() => game.modules.get("adventurers-ledger").api.listSeries()),
  ).toEqual([]);
  expect(await issue(payer, series.id, "guild:1")).toEqual({ error: "Forbidden" });
  await verifyFirstIssue(gm);

  const invoiceId = await settleOccurrences(gm, payer, series);

  expect(await dndBalances(gm, actorId)).toMatchObject({ gp: 16, sp: 2 });
  await reloadWhisperHistory(gm, "Returning tomorrow.", "Cora");
  expect(await issue(gm, series.id, "guild:1")).toEqual({
    invoiceId,
    created: false,
  });

  const manager = await openManager(gm);

  await manager.getByRole("button", { name: "History", exact: true }).click();
  await assertHistory(manager.locator('[data-manager-panel="history"]'), testInfo, "gm");
  await reopenHistory(payer, testInfo);
  await revokeRecipient(gm, series);
  expect(await issue(gm, series.id, "guild:3")).toEqual({ error: "InvalidRecipient" });
});
