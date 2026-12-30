import { sendAndOpen } from "../helpers/review.js";
import { captureUI } from "../helpers/evidence.js";
import { reloadWhisperHistory } from "../helpers/response-comments.js";
import { compose, history, seedActor } from "../helpers/invoice.js";
import { readInvoices } from "../helpers/issuance.js";
import { invoicePopup } from "../helpers/payment.js";
import { expect, test } from "../helpers/world.js";

const description = "Market stall license";

async function createRecipients(gm) {
  return gm.evaluate(async () => {
    const offline = await foundry.documents.User.create({
      name: "Offline Payer",
      role: CONST.USER_ROLES.PLAYER,
    });
    const bystander = game.users.find((user) => user.name === "Bystander");
    const records = await foundry.documents.Actor.createDocuments(
      [
        [bystander, "Dara"],
        [offline, "Elin"],
      ].map(([user, name]) => ({
        name,
        type: "character",
        ownership: { [user.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER },
        system: { currency: { gp: 20 } },
      })),
    );
    return {
      dara: records.find((actor) => actor.name === "Dara").id,
      elin: records.find((actor) => actor.name === "Elin").id,
      bystander: bystander.id,
    };
  });
}

async function sendBatch(gm, actorId, testInfo) {
  const panel = await compose(gm, { actorId, description, amount: 4 });
  await panel.locator("[name=title]").fill("Stall licenses");
  const presence = panel.getByRole("group", { name: "Connection status" });
  await presence.getByRole("button", { name: "Offline" }).click();
  await expect(panel.getByLabel("Dara · Bystander")).toBeHidden();
  await panel.getByLabel("Elin · Offline Payer").check();
  await presence.getByRole("button", { name: "Online" }).click();
  await panel.getByLabel("Dara · Bystander").check();
  await captureUI(gm, testInfo, "mass-recipient-picker");
  await panel.getByRole("button", { name: "Review transaction" }).click();
  await sendAndOpen(gm.locator(".invoices-review-page:visible"), "Send to 3 recipients");
  await expect.poll(() => readInvoices(gm)).toHaveLength(3);
}

async function checkRecipient(page, actorId) {
  await expect
    .poll(async () =>
      (await readInvoices(page)).map(({ snapshot }) => ({
        actorId: snapshot.actorId,
        description: snapshot.description,
        price: snapshot.lines[0].amount,
      })),
    )
    .toEqual([{ actorId, description, price: 4 }]);
}

test("INV-B01 a mass invoice routes per recipient and tracks outcomes and live connection filters", async ({
  world,
}, testInfo) => {
  const { gm, open } = world;
  const payer = await open("Payer");
  const bystander = await open("Bystander");
  const { actorId } = await seedActor(gm);
  const recipients = await createRecipients(gm);
  await sendBatch(gm, actorId, testInfo);
  await invoicePopup(payer, description).getByRole("button", { name: "Pay full balance" }).click();
  const declining = invoicePopup(bystander, description);
  await declining.getByLabel("Comment (optional unless declining)").fill("Returning tomorrow.");
  await declining.getByRole("button", { name: "Decline" }).click();
  await checkRecipient(payer, actorId);
  await checkRecipient(bystander, recipients.dara);
  await reloadWhisperHistory(gm, "Returning tomorrow.", "Dara");
  const panel = await history(gm);
  await panel
    .locator(".invoices-history-record-card__title")
    .filter({ hasText: "Stall licenses" })
    .click();
  await expect(panel.locator("[data-history-recipient]")).toHaveCount(3);
  await checkRecipient(await open("Offline Payer"), recipients.elin);
  const balances = await gm.evaluate(
    (ids) => ids.map((actorId) => game.actors.get(actorId).system.currency.gp),
    [actorId, recipients.dara, recipients.elin],
  );
  expect(balances).toEqual([16, 20, 20]);
  await captureUI(gm, testInfo, "batch-history");
});

async function verifyBatchHistory(gm, count) {
  const panel = await history(gm);
  const group = panel.locator(".invoices-history-record-card").filter({ hasText: "Partial batch" });
  if (count < 2) await expect(group).toContainText(count + " of 2 delivered");
  await group.locator(".invoices-history-record-card__title").click();
  await expect(panel.locator("[data-history-open]")).toHaveCount(count);
  await expect(panel.getByText("Unsent", { exact: true })).toHaveCount(2 - count);
  await expect(panel.getByText("Issued price", { exact: true }).locator("+ dd")).toContainText(
    count * 4 + " gp",
  );
}

function cancelNextInvoice(gm) {
  return gm.evaluate(() => {
    const hookId = Hooks.on("preCreateJournalEntry", (document) => {
      if (!document.getFlag("adventurers-ledger", "invoice")) return;
      Hooks.off("preCreateJournalEntry", hookId);
      return false;
    });
  });
}

test("INV-B02 a partial batch can be retried after reload without replacing delivered invoices", async ({
  world,
}) => {
  const { gm } = world;
  const { actorId } = await seedActor(gm);
  await createRecipients(gm);
  const panel = await compose(gm, { actorId, description: "Batch retry", amount: 4 });
  await panel.locator("[name=title]").fill("Partial batch");
  await panel.getByLabel("Dara · Bystander").check();
  await cancelNextInvoice(gm);
  await panel.getByRole("button", { name: "Review transaction" }).click();
  await sendAndOpen(gm.locator(".invoices-review-page:visible"), "Send to 2 recipients");
  await expect.poll(() => readInvoices(gm)).toHaveLength(1);
  const [delivered] = await readInvoices(gm);
  await verifyBatchHistory(gm, 1);
  await gm.reload();
  await gm.waitForFunction(() => game.ready);
  const roster = await history(gm);
  await roster.getByRole("button", { name: "Partial batch", exact: true }).click();
  await retryPartialBatch(gm, roster);
  const invoices = await readInvoices(gm);
  await verifyBatchHistory(gm, 2);
  expect(invoices).toHaveLength(2);
  expect(invoices.find((invoice) => invoice.id === delivered.id)).toEqual(delivered);
});

async function retryPartialBatch(gm, roster) {
  const retry = roster.getByRole("button", { name: "Retry 1 unsent" });
  await cancelNextInvoice(gm);
  await retry.press("Enter");
  await expect(roster.getByText("Delivery could not be confirmed.")).toBeVisible();
  await expect(retry).toBeEnabled();
  await retry.press("Enter");
  await expect(roster.locator("[data-history-recipient]")).toHaveCount(2);
}
