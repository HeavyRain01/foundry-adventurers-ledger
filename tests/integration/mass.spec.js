import { captureUI } from "./helpers/evidence.js";
import { seedActor } from "./helpers/invoice.js";
import { fillQuote, openIssuance, readInvoices } from "./helpers/issuance.js";
import { invoicePopup } from "./helpers/payment.js";
import { expect, test } from "./helpers/world.js";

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
    return { dara: records[0].id, elin: records[1].id, bystander: bystander.id };
  });
}

async function sendBatch(gm, actorId, recipients, testInfo) {
  const panel = await openIssuance(gm, "Mass transactions");
  await fillQuote(panel, actorId, description);
  await panel.getByLabel("Batch name").fill("Stall licenses");
  const presence = panel.getByLabel("Connection status");
  await presence.selectOption("offline");
  await expect(panel.getByLabel("Dara · Bystander")).toBeHidden();
  await panel.getByLabel("Elin · Offline Payer").check();
  await presence.selectOption("online");
  await panel.getByLabel("Filter by recipient").selectOption(recipients.bystander);
  await panel.getByLabel("Filter by Actor").selectOption(recipients.dara);
  await panel.getByLabel("Dara · Bystander").check();
  await captureUI(gm, testInfo, "mass-recipient-picker");
  await panel.getByRole("button", { name: "Send batch" }).click();
  return gm.getByRole("dialog", { name: "Batch tracking · Stall licenses" });
}

async function checkOutcomes(tracking) {
  await expect(tracking.getByText("Cora · Payer · Fulfilled")).toBeVisible();
  await expect(tracking.getByText("Dara · Bystander · Denied")).toBeVisible();
  await expect(tracking.getByText("Elin · Offline Payer · Pending")).toBeVisible();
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

async function checkTrackingFilters(tracking, recipients, open) {
  const actor = tracking.getByLabel("Filter by Actor");
  const recipient = tracking.getByLabel("Filter by recipient");
  const presence = tracking.getByLabel("Connection status");
  const pending = tracking.getByText("Elin · Offline Payer · Pending");
  await actor.selectOption(recipients.dara);
  await expect(pending).toBeHidden();
  await actor.selectOption("");
  await recipient.selectOption(recipients.bystander);
  await expect(tracking.getByText("Cora · Payer · Fulfilled")).toBeHidden();
  await recipient.selectOption("");
  await presence.selectOption("offline");
  await expect(pending).toBeVisible();
  const offline = await open("Offline Payer");
  await expect(invoicePopup(offline, description)).toBeVisible();
  await checkRecipient(offline, recipients.elin);
  await expect(pending).toBeHidden();
  await presence.selectOption("online");
  await checkOutcomes(tracking);
}

test("INV-B01 a mass invoice routes per recipient and tracks outcomes and live connection filters", async ({
  world,
}, testInfo) => {
  const { gm, open } = world;
  const payer = await open("Payer");
  const bystander = await open("Bystander");
  const { actorId } = await seedActor(gm);
  const recipients = await createRecipients(gm);
  const tracking = await sendBatch(gm, actorId, recipients, testInfo);
  await expect(tracking.getByText("Elin · Offline Payer · Pending")).toBeVisible();
  await invoicePopup(payer, description).getByRole("button", { name: "Pay full balance" }).click();
  await invoicePopup(bystander, description).getByRole("button", { name: "Decline" }).click();
  await checkOutcomes(tracking);
  await checkRecipient(payer, actorId);
  await checkRecipient(bystander, recipients.dara);
  await gm.reload();
  await gm.waitForFunction(() => game.ready);
  const panel = await openIssuance(gm, "Mass transactions");
  await panel.getByRole("button", { name: "Track batch" }).click();
  await checkOutcomes(tracking);
  await checkTrackingFilters(tracking, recipients, open);
  const balances = await gm.evaluate(
    (ids) => ids.map((actorId) => game.actors.get(actorId).system.currency.gp),
    [actorId, recipients.dara, recipients.elin],
  );
  expect(balances).toEqual([16, 20, 20]);
  await captureUI(gm, testInfo, "reopened-batch-tracking");
});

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
  const panel = await openIssuance(gm, "Mass transactions");
  await fillQuote(panel, actorId, "Batch retry");
  await panel.getByLabel("Batch name").fill("Partial batch");
  await panel.getByLabel("Dara · Bystander").check();
  await cancelNextInvoice(gm);
  await panel.getByRole("button", { name: "Send batch" }).click();
  const tracking = gm.getByRole("dialog", { name: "Batch tracking · Partial batch" });
  await expect(tracking.getByText("Cora · Payer · Unsent")).toBeVisible();
  const [delivered] = await readInvoices(gm);
  await gm.reload();
  await gm.waitForFunction(() => game.ready);
  const reopened = await openIssuance(gm, "Mass transactions");
  await reopened.getByRole("button", { name: "Track batch" }).click();
  await tracking.getByRole("button", { name: "Retry unsent transactions" }).click();
  await expect(tracking.getByText("Cora · Payer · Pending")).toBeVisible();
  const invoices = await readInvoices(gm);
  expect(invoices).toHaveLength(2);
  expect(invoices.find((invoice) => invoice.id === delivered.id)).toEqual(delivered);
});
