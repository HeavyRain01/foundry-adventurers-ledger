import { compose, historyRecord, incoming, saved, seedActor } from "./helpers/invoice.js";
import { seedIssuedDelivery, seedScheduledReward } from "./helpers/player-invoice.js";
import { sendQuote } from "./helpers/payment.js";
import { expect, test } from "./helpers/world.js";

async function captureInvoice(popup, info, width) {
  await popup.page().setViewportSize({ width: 1440, height: 1600 });
  await popup
    .page()
    .locator("#notifications .notification")
    .filter({ hasText: /no Token in this Scene|screen resolution/i })
    .evaluateAll((notes) => notes.forEach((note) => note.click()));
  await popup.evaluate((element, paneWidth) => {
    const app = foundry.applications.instances.get(element.id);
    app.setPosition({ width: paneWidth, height: "auto" });
  }, width);
  await expect.poll(async () => Math.round((await popup.boundingBox()).width)).toBe(width);
  const icons = popup.locator(".invoices-charge-indicator img");
  if ((await icons.count()) === 5) await verifyGrouping(icons);
  const path = info.outputPath(`player-invoice-${width}.png`);
  await popup.screenshot({ path });
  await info.attach(`player-invoice-${width}`, { path, contentType: "image/png" });
}

test("PI-U01 review shows the payment and History reopens its issued receipt", async ({
  world,
}, info) => {
  const { gm, open } = world;
  const payer = await open("Payer");
  const seed = await seedActor(gm);
  const description = "Passage for one loaded cart.";
  const form = await compose(gm, { ...seed, description, amount: 5 });
  await form.getByRole("button", { name: /Preview quote|Review transaction/ }).click();
  const preview = gm.getByRole("dialog", { name: "Review transaction" });
  await expect(preview.locator("[data-charge-ratio]")).toHaveText("5/20");
  await expect(preview.getByRole("button", { name: "Pay full balance" })).toHaveCount(0);
  expect(await saved(gm, seed.actorId, description)).toMatchObject({ id: null, balance: 20 });
  await sendQuote(form);
  const popup = incoming(payer);
  await expect(popup.locator("[data-charge-ratio]")).toHaveText("5/20");
  await expect(popup).toHaveClass(/invoices-player-invoice--arriving/);
  expect(Math.round((await popup.boundingBox()).width)).toBe(740);
  await captureInvoice(popup, info, 740);
  await captureInvoice(popup, info, 594);
  await captureInvoice(popup, info, 360);
  await popup.getByRole("button", { name: "Pay full balance" }).click();
  await expect
    .poll(() => saved(gm, seed.actorId, description))
    .toMatchObject({ status: "paid", balance: 15 });
  const record = await historyRecord(payer);
  await expect(record.locator(".invoices-history-status")).toHaveText("Paid");
  await expect(popup.getByRole("button", { name: "Pay full balance" })).toHaveCount(0);
});

test("PI-U02 mixed issued delivery shows five charges, six grants and recipient-safe schedule", async ({
  world,
}, info) => {
  const { gm, open } = world;
  const payer = await open("Payer");
  const seed = await seedActor(gm);
  await waitForEnrollment(gm, seed.payerId);
  const journalId = await seedIssuedDelivery(gm, seed);
  const popup = incoming(payer);
  await expect(popup.locator("[data-charge-ratio]")).toHaveText([
    "5/150",
    "8/24",
    "12/40",
    "1/4",
    "5/2",
  ]);
  await expect(popup.locator(".invoices-reward-indicator")).toHaveCount(6);
  await expect(popup.getByText("Short 3", { exact: true })).toBeVisible();
  await expect(popup.getByRole("button", { name: "Pay full balance" })).toBeDisabled();
  await expect(
    popup.locator("dt").filter({ hasText: "Planned when issued" }).locator("+ dd"),
  ).toHaveText("21 Harvest · 09:00");
  await captureInvoice(popup, info, 594);
  await captureInvoice(popup, info, 360);
  await revokeJournal(gm, payer, popup, journalId, seed.payerId);
});

async function revokeJournal(gm, payer, popup, journalId, payerId) {
  await gm.evaluate(
    ({ journalId, payerId }) => game.journal.get(journalId).update({ [`ownership.${payerId}`]: 0 }),
    { journalId, payerId },
  );
  await payer.waitForFunction((entryId) => !game.journal.get(entryId)?.visible, journalId);
  await popup.getByRole("button", { name: "Open Journal" }).click();
  await expect(popup.getByRole("button", { name: "Open Journal" })).toBeHidden();
  await expect(popup.getByText("Courier Guild Hall", { exact: true })).toBeVisible();
}

async function waitForEnrollment(gm, payerId) {
  await gm.waitForFunction(
    (playerId) =>
      Object.keys(game.users.get(playerId).getFlag("adventurers-ledger", "publicKeys") ?? {})
        .length > 0,
    payerId,
  );
}

async function verifyGrouping(icons) {
  const boxes = await icons.evaluateAll((images) =>
    images.map((image) => {
      const { x, y, width } = image.getBoundingClientRect();
      return { x, y, width };
    }),
  );
  expect(boxes.map((box) => box.width)).toEqual([64, 64, 64, 64, 64]);
  expect(boxes[0].y).toBe(boxes[2].y);
  expect(boxes[3].y).toBeGreaterThan(boxes[2].y);
  expect(boxes[4].y).toBe(boxes[3].y);
  expect((boxes[3].x + boxes[4].x) / 2).toBeCloseTo(boxes[1].x, 0);
}

test("PI-U03 scheduled rewards require the addressed recipient to accept", async ({ world }) => {
  const { gm, open } = world;
  const payer = await open("Payer");
  const seed = await seedActor(gm);
  await waitForEnrollment(gm, seed.payerId);
  await seedScheduledReward(gm, seed);
  const popup = incoming(payer);
  await expect(popup.getByRole("heading", { name: "Courier commendation" })).toBeVisible();
  await expect(popup.getByText("Scheduled for 14 Harvest")).toBeVisible();
  await expect(popup.getByRole("heading", { name: "You pay" })).toHaveCount(0);
  await popup.getByRole("button", { name: "Close Window" }).click();
  const read = () => saved(gm, seed.actorId, "Reward for the completed guild route.");
  expect(await read()).toMatchObject({ status: "pending", balance: 20 });
  await payer.reload();
  await popup.getByLabel(/Comment/).fill("Delivery confirmed.");
  await popup.getByRole("button", { name: "Accept rewards" }).click();
  await expect.poll(read).toMatchObject({ status: "paid", balance: 30 });
  await expect(
    (await historyRecord(payer, undefined, { realTime: true })).locator(
      ".invoices-history-response-comment",
    ),
  ).toHaveText("Delivery confirmed.");
});
