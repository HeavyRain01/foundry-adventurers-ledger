import { sendReminder, captureReminder } from "./helpers/reminder.js";
import { issueOriginalCoins } from "./helpers/invoice.js";
import { verifyReceipt } from "./helpers/reminder.js";
import { captureUI } from "./helpers/evidence.js";
import { incoming, history, historyRecord, issue, seedActor } from "./helpers/invoice.js";
import { closeLedger } from "./helpers/manager.js";
import { dndBalances, invoicePopup, invoiceRecord, paySelected } from "./helpers/payment.js";
import { expect, test } from "./helpers/world.js";

function reminder(page) {
  return incoming(page).filter({ has: page.locator("[data-reminder-id]") });
}

async function reopenPending(payer, popup) {
  const badge = payer.locator("[data-invoice-manager] [data-pending-count]");

  await expect(badge).toHaveText("1");
  await payer.locator("[data-invoice-manager]").click();

  const history = payer.locator('[data-manager-panel="pending"]:visible');

  await expect(history.getByRole("heading", { name: "My pending invoices" })).toBeVisible();
  await expect(history.locator("[name=status]")).toHaveCount(0);
  await expect(
    history.locator(".invoices-filter-block__summary [data-pending-hint]"),
  ).toBeVisible();
  await expect(
    payer.locator("[data-pane-controls]:visible [data-pending-count]").first(),
  ).toHaveText("1");
  await history.evaluate((root) => {
    root.style.inlineSize = root.style.minInlineSize = root.style.maxInlineSize = "412px";
  });
  await history.screenshot({ path: test.info().outputPath("pending-412.png") });
  await history.locator("[data-history-open]").first().press("Enter");
  await expect(popup).toBeVisible();
  await popup.locator("[data-card-collection]").click();
  await expect(history.locator("[data-history-open]").first()).toBeFocused();
  await closeLedger(payer);

  return badge;
}

async function eventTypes(gm, description) {
  return (await invoiceRecord(gm, description))?.history?.events.map((event) => event.type);
}

async function showEvents(page, description, labels) {
  const row = await historyRecord(page, description);

  await row.getByText("Status history", { exact: true }).click();
  await expect(row.locator("ol strong")).toHaveText(labels);
}

test("TX-H01 reminds an online recipient and records viewing and fulfillment once", async ({
  world,
}, info) => {
  const { gm, open, rejoin } = world;
  const payer = await open("Payer");
  const seed = await seedActor(gm);
  const description = "Guild maintenance dues";
  const popup = invoicePopup(payer, description);

  await issue(gm, seed, description, 5);
  await expect.poll(() => eventTypes(gm, description)).toEqual(["created", "viewed"]);
  await closeLedger(payer);

  const badge = await reopenPending(payer, popup);

  await verifyOnlineReminder(gm, payer, description, badge, seed, info);
  await popup.getByRole("button", { name: "Pay full balance" }).click();
  await expect
    .poll(() => eventTypes(gm, description))
    .toEqual(["created", "viewed", "reminder", "fulfilled"]);
  await expect(badge).toBeHidden();
  await rejoin(payer, "Payer");
  await expect(reminder(payer)).toBeHidden();

  const labels = ["Issued", "Opened by recipient", "Reminder sent", "Fulfilled"];

  await showEvents(payer, description, labels);
  expect(await dndBalances(gm, seed.actorId)).toMatchObject({ gp: 15 });
});

async function remindAfterInstallment(gm, payer, seed, description) {
  await sendReminder(await historyRecord(gm, description), gm, { keys: ["issueElapsedReal"] });
  await closeLedger(gm);
  await expect(reminder(payer).locator(".invoices-reminder-text")).toContainText(
    "Time since issue",
  );
  expect(await dndBalances(gm, seed.actorId)).toMatchObject({ gp: 18 });
  await expect(payer.getByRole("dialog", { name: "Transaction reminder" })).toHaveCount(0);
}

async function declineAfterInstallment(world, seed, description, payer) {
  await issueOriginalCoins(world.gm, seed, description, 7);

  const popup = invoicePopup(payer, description);

  await popup.getByLabel(/Comment/).fill("First installment.");
  await paySelected(popup, [[/^gp /, 2]]);
  await expect
    .poll(() => eventTypes(world.gm, description))
    .toEqual(["created", "viewed", "partiallyFulfilled"]);
  await remindAfterInstallment(world.gm, payer, seed, description);
  await popup.getByLabel("Comment (optional unless declining)").fill("Returning tomorrow.");
  await popup.getByRole("button", { name: "Decline" }).click();
  await popup.getByRole("button", { name: "Decline balance" }).click();
  await expect
    .poll(() => eventTypes(world.gm, description))
    .toEqual(["created", "viewed", "partiallyFulfilled", "reminder", "declined"]);
  await payer.goto("about:blank");
}

async function verifyOfflineDelivery(world, payer, bystander, description, info) {
  const privateMessage = "<b>Guild meeting tomorrow</b>";

  await sendReminder(await historyRecord(world.gm, description), world.gm, {
    text: privateMessage,
    keys: ["latestGame", "latestElapsedGame"],
  });
  await expect(reminder(bystander)).toBeHidden();
  await expect((await history(bystander)).locator("article")).toHaveCount(0);
  await world.rejoin(payer, "Payer");

  const received = reminder(payer);

  await expect(received.getByText(privateMessage, { exact: true })).toBeVisible();

  const notice = received.locator(".invoices-reminder-notice").filter({ hasText: privateMessage });

  await expect(notice.locator("table, time")).toHaveCount(0);
  await expect(notice).not.toContainText("Real world");
  await expect(received.locator(".invoices-invoice-payment-record")).toContainText("Declined");
  await expect(received.locator(".invoices-invoice-response")).toHaveCount(0);
  await captureReminder(received, "declined");
  await captureUI(payer, info, "offline-declined-reminder");
  await received.locator("[data-invoice-done]").click();
}

async function commentedHistory(page, description, labels, width, info) {
  await showEvents(page, description, labels);

  const panel = page.locator('[data-manager-panel="history"]');
  const comments = panel.locator(".invoices-history-response-comment");

  await expect(comments).toHaveText(["First installment.", "Returning tomorrow."]);
  await panel.evaluate((host, pixels) => {
    host.style.boxSizing = "content-box";
    host.style.width = host.style.minWidth = pixels + "px";
    host.style.padding = "0";
  }, width);

  const history = panel.locator(".invoices-history");

  await expect.poll(async () => Math.round((await history.boundingBox()).width)).toBe(width);

  const path = info.outputPath(`response-history-${width}.png`);

  await history.screenshot({ path });
  await info.attach(`response-history-${width}`, { path, contentType: "image/png" });
}

function verifyAttribution(events, seed, gmId) {
  expect(events.map(({ userId }) => userId)).toEqual([
    gmId,
    seed.payerId,
    seed.payerId,
    gmId,
    seed.payerId,
    gmId,
  ]);
  expect(events.every(({ actorId }) => actorId === seed.actorId)).toBe(true);

  const times = events.map(({ timestamp }) => timestamp);

  expect(times.every((timestamp) => Number.isSafeInteger(timestamp) && timestamp > 0)).toBe(true);
  expect(times).toEqual([...times].sort((first, second) => first - second));
}

test("TX-H02 delivers a private offline reminder after decline and preserves confirmed progress", async ({
  world,
}, info) => {
  const { gm, open, rejoin } = world;
  const payer = await open("Payer");
  const bystander = await open("Bystander");
  const seed = await seedActor(gm);
  const description = "Caravan expenses";

  await declineAfterInstallment(world, seed, description, payer);
  await verifyOfflineDelivery(world, payer, bystander, description, info);

  const labels = [
    "Issued",
    "Opened by recipient",
    "Partially paid",
    "Reminder sent",
    "Declined",
    "Reminder sent",
  ];

  await rejoin(payer, "Payer");
  await expect(reminder(payer)).toBeHidden();
  await commentedHistory(payer, description, labels, 412, info);
  await commentedHistory(gm, description, labels, 828, info);
  await captureUI(gm, info, "declined-transaction-timeline");

  const { history: ledger, status, contributions } = await invoiceRecord(gm, description);

  verifyAttribution(ledger.events, seed, await gm.evaluate(() => game.user.id));
  expect(status).toBe("denied");
  expect(contributions.map(({ amounts }) => amounts)).toEqual([[2]]);
  verifyReceipt(contributions[0].receipt);
  expect(await dndBalances(gm, seed.actorId)).toMatchObject({ gp: 18 });
});

async function verifyOnlineReminder(gm, payer, description, badge, seed, info) {
  await sendReminder(await historyRecord(gm, description), gm, {
    keys: [
      "issueReal",
      "issueGame",
      "issueElapsedReal",
      "issueElapsedGame",
      "latestReal",
      "latestGame",
      "latestElapsedReal",
      "latestElapsedGame",
    ],
  });
  await expect(badge).toHaveText("1");
  await expect(reminder(payer)).toContainText(description);

  const notice = reminder(payer).locator(".invoices-reminder-notice");

  await expect(notice.locator("table")).toHaveCount(0);
  await expect(notice).toContainText("It was issued on");
  await expect(notice).toContainText("Time since the last status change");
  await expect(notice).toContainText("(game time)");
  await expect(notice).toContainText("(real time)");
  expect(await dndBalances(gm, seed.actorId)).toMatchObject({ gp: 20 });
  await captureReminder(reminder(payer), "player", info);
  await expect(payer.getByRole("dialog", { name: "Transaction reminder" })).toHaveCount(0);
}
