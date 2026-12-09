import { captureUI } from "./helpers/evidence.js";
import { history, historyRecord, issue, seedActor } from "./helpers/invoice.js";
import { closeLedger } from "./helpers/manager.js";
import { dndBalances, invoicePopup, invoiceRecord, paySelected } from "./helpers/payment.js";
import { expect, test } from "./helpers/world.js";

function reminder(page) {
  return page.getByRole("dialog", { name: "Transaction reminder", exact: true });
}

async function rowFor(page, description) {
  return historyRecord(page, description);
}

async function sendReminder(row, page, { text, basis } = {}) {
  await row.getByRole("button", { name: "Send reminder" }).click();
  const form = page.getByRole("dialog", { name: "Send reminder" });
  if (text) await form.getByRole("textbox", { name: "Custom message (optional)" }).fill(text);
  if (basis)
    await form
      .getByRole("combobox", { name: "Include real-world elapsed time" })
      .selectOption(basis);
  await form.getByRole("button", { name: "Send reminder" }).click();
  await expect(form).toBeHidden();
}

async function eventTypes(gm, description) {
  return (await invoiceRecord(gm, description))?.history?.events.map((event) => event.type);
}

async function showEvents(page, description, labels) {
  const row = await rowFor(page, description);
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
  await popup.getByRole("button", { name: "Close Window" }).click();
  await sendReminder(await rowFor(gm, description), gm);
  await expect(reminder(payer)).toContainText(description);
  await expect(reminder(payer)).not.toContainText("measured at send time");
  expect(await dndBalances(gm, seed.actorId)).toMatchObject({ gp: 20 });
  await captureUI(payer, info, "online-reminder");
  await reminder(payer).getByRole("button", { name: "Review transaction" }).click();
  await popup.getByRole("button", { name: "Pay full balance" }).click();
  await expect
    .poll(() => eventTypes(gm, description))
    .toEqual(["created", "viewed", "reminder", "fulfilled"]);
  await rejoin(payer, "Payer");
  await expect(reminder(payer)).toBeHidden();
  const labels = ["Issued", "Opened by recipient", "Reminder sent", "Fulfilled"];
  await showEvents(payer, description, labels);
  expect(await dndBalances(gm, seed.actorId)).toMatchObject({ gp: 15 });
});

async function remindAfterInstallment(gm, payer, seed, description) {
  await sendReminder(await rowFor(gm, description), gm, { basis: "issue" });
  await closeLedger(gm);
  await expect(reminder(payer).getByText(/since Issued .*measured at send time/)).toBeVisible();
  expect(await dndBalances(gm, seed.actorId)).toMatchObject({ gp: 18 });
  await reminder(payer).getByRole("button", { name: "Review transaction" }).click();
}

async function declineAfterInstallment(world, seed, description, payer) {
  await issue(world.gm, seed, description, 7);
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
  await sendReminder(await rowFor(world.gm, description), world.gm, {
    text: privateMessage,
    basis: "latest",
  });
  await expect(reminder(bystander)).toBeHidden();
  await expect((await history(bystander)).locator("article")).toHaveCount(0);
  await world.rejoin(payer, "Payer");
  const received = reminder(payer);
  await expect(received.getByText(privateMessage, { exact: true })).toBeVisible();
  await expect(received.getByText(/since Declined .*measured at send time/)).toBeVisible();
  await expect(received.getByText(/transaction is closed/)).toBeVisible();
  await expect(received.getByRole("button", { name: "Review transaction" })).toBeVisible();
  await captureUI(payer, info, "offline-declined-reminder");
  await received.getByRole("button", { name: "Close", exact: true }).click();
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
  expect(contributions).toEqual([{ amounts: [2] }]);
  expect(await dndBalances(gm, seed.actorId)).toMatchObject({ gp: 18 });
});
