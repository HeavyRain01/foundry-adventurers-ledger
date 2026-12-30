import { reopenInstallment } from "../helpers/invoice.js";
import { sendAndOpen } from "../helpers/review.js";
import { captureUI } from "../helpers/evidence.js";
import { compose, historyRecord, incoming, issue, saved, seedActor } from "../helpers/invoice.js";
import { invoiceRecord } from "../helpers/payment.js";
import { expect, test } from "../helpers/world.js";

test("INV-W01 an online owner pays once and both users reopen the saved outcome", async ({
  world,
}, info) => {
  const { gm, open } = world;
  const payer = await open("Payer");
  const seed = await seedActor(gm);
  const description = "Dinner <strong>for two</strong>";
  const composer = await compose(gm, { ...seed, description, amount: 5 });
  await captureUI(gm, info, "invoice-composer");
  await composer.getByRole("button", { name: "Review transaction" }).click();
  await sendAndOpen(gm.locator(".invoices-review-page:visible"), "Send to 1 recipient");
  const popup = incoming(payer);
  await expect(popup.getByRole("paragraph").filter({ hasText: description })).toBeVisible();
  await captureUI(payer, info, "online-invoice");
  await popup.getByRole("button", { name: "Pay full balance" }).dblclick();
  const read = () => saved(gm, seed.actorId, description);
  await expect.poll(read).toMatchObject({ status: "paid", balance: 15 });
  await expect(gm.locator("[data-response-history]").first()).toHaveCount(1);
  await expect(payer.locator("[data-response-history]")).toHaveCount(0);
  await expect(gm.getByText("Transaction for Cora: Fulfilled.", { exact: true })).toBeVisible();
  await Promise.all([gm.reload(), payer.reload()]);
  for (const page of [gm, payer]) await expectPaidHistory(page, description);
  expect(await read()).toMatchObject({ status: "paid", balance: 15 });
  await info.attach("saved-invoice", {
    body: JSON.stringify(await read()),
    contentType: "application/json",
  });
  await captureUI(payer, info, "reopened-player-history");
  await captureUI(gm, info, "final-ui");
});

async function expectPaidHistory(page, description) {
  const record = await historyRecord(page, description);
  await expect(record.getByText("Issued price", { exact: true }).locator("+ dd")).toHaveText(
    "5 gp",
  );
  await expect(record.getByText("Cora", { exact: true }).first()).toBeVisible();
}

test("INV-W02 an offline owner can reopen a dismissed invoice and deny without payment", async ({
  world,
}, info) => {
  const { gm, open } = world;
  const seed = await seedActor(gm);
  await issue(gm, seed, "Lodging", 7);
  const payer = await open("Payer");
  const popup = incoming(payer);
  await expect(popup.getByRole("heading", { name: "Lodging", exact: true })).toBeVisible();
  await popup.locator("[data-card-collection]").click();
  await expect(popup).toBeHidden();
  await expect
    .poll(() => saved(gm, seed.actorId, "Lodging"))
    .toMatchObject({ status: "pending", balance: 20 });
  await reopenInstallment(payer);
  await expect(popup.getByRole("heading", { name: "Lodging", exact: true })).toBeVisible();
  await verifyBlankDecline(popup, info);
  await popup.getByLabel(/Comment/).fill("Returning tomorrow.");
  await popup.getByRole("button", { name: "Decline" }).click();
  await expect
    .poll(() => saved(gm, seed.actorId, "Lodging"))
    .toMatchObject({ status: "denied", balance: 20 });
  await expect(gm.getByText("Transaction for Cora: Declined.", { exact: true })).toBeVisible();
  await captureUI(gm, info, "final-ui");
});

test("INV-W03 an offline recipient opens an invoice and queues payment before the GM reconnects", async ({
  world,
}, info) => {
  const { gm, open } = world;
  const enrolled = await open("Payer");
  const seed = await seedActor(gm);
  await gm.waitForFunction(
    (playerId) => game.users.get(playerId).getFlag("adventurers-ledger", "publicKeys"),
    seed.payerId,
  );
  const payerContext = enrolled.context();
  await enrolled.close();
  await issue(gm, seed, "Carriage", 4);
  const gameUrl = gm.url();
  const gmContext = gm.context();
  await gm.close();
  const payer = await payerContext.newPage();
  await payer.goto(gameUrl);
  await payer.waitForFunction(() => game.ready && !game.users.activeGM);
  await payCommentedFare(incoming(payer));
  const reconnected = await gmContext.newPage();
  await reconnected.goto(gameUrl);
  await reconnected.waitForFunction(() => game.ready && game.user.isGM);
  await expectQueuedResult(reconnected, seed.actorId);
  await followResponseWhisper(reconnected);
  await captureUI(reconnected, info, "final-ui");
});

async function verifyBlankDecline(popup, info) {
  await popup.getByLabel(/Comment/).fill("   ");
  await popup.getByRole("button", { name: "Decline" }).click();
  await expect(popup.getByRole("alert")).toHaveText("Enter a reason to decline.");
  await expect(popup.getByLabel(/Comment/)).toBeFocused();
  await info.attach("decline-validation", {
    body: await popup.screenshot(),
    contentType: "image/png",
  });
}

async function payCommentedFare(popup) {
  await expect(popup).toBeVisible();
  await popup.getByLabel(/Comment/).fill("Carriage fare <paid>");
  await popup.getByRole("button", { name: "Pay full balance" }).click();
  await expect(popup).toBeHidden();
}

async function followResponseWhisper(gm) {
  await gm.evaluate(() => ui.sidebar.expand());
  const whisper = gm
    .locator(".invoices-invoice-response-whisper")
    .filter({ hasText: "Carriage fare <paid>" });
  await whisper.getByRole("button", { name: "Open history entry" }).click();
  const entry = gm.locator('[data-manager-panel="history"] .invoices-history-response-comment');
  await expect(entry).toHaveText("Carriage fare <paid>");
  await expect(entry).toBeVisible();
  await gm.locator('.invoices-workspace [data-action="toggleSidebarSpace"]').click();
  await whisper.getByRole("button", { name: "Open history entry" }).click();
  await expect(entry).toBeVisible();
  await gm.locator('.invoices-workspace [data-action="collapse"]').click();
  await whisper.getByRole("button", { name: "Open history entry" }).click();
  await expect(gm.locator(".invoices-workspace")).not.toHaveClass(/minimiz/);
  await expect(entry).toBeVisible();
}

async function expectQueuedResult(gm, actorId) {
  await expect
    .poll(() => saved(gm, actorId, "Carriage"))
    .toMatchObject({ status: "paid", balance: 16 });
  const { history: ledger } = await invoiceRecord(gm, "Carriage");
  expect(ledger.events.map(({ type }) => type)).toEqual(["created", "viewed", "fulfilled"]);
}

test("An affordable queued payment records insufficient resources if the balance is spent before processing", async ({
  world,
}) => {
  const { gm, open } = world;
  const payer = await open("Payer");
  const seed = await seedActor(gm);
  await issue(gm, seed, "Dock fee", 5);
  const popup = incoming(payer);
  await expect(popup.getByRole("heading", { name: "Dock fee", exact: true })).toBeVisible();
  const context = gm.context();
  const url = gm.url();
  await gm.close();
  await payer.waitForFunction(() => !game.users.activeGM);
  await popup.getByRole("button", { name: "Pay full balance" }).click();
  await expect(popup).toBeHidden();
  await payer.evaluate(async (id) => {
    await game.actors.get(id).update({ "system.currency.gp": 0 });
  }, seed.actorId);
  const reconnected = await context.newPage();
  await reconnected.goto(url);
  await reconnected.waitForFunction(() => game.ready && game.user.isGM);
  await expect
    .poll(() => saved(reconnected, seed.actorId, "Dock fee"))
    .toMatchObject({ status: "insufficient", balance: 0 });
  const record = await historyRecord(reconnected, "Dock fee");
  await expect(record.locator(".invoices-history-status")).toHaveText("Insufficient funds");
});
