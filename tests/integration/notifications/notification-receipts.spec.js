import { click, ledger, send, setup } from "../helpers/shared-flow.js";
import { history, historyRecord, issueOriginalCoins, seedActor } from "../helpers/invoice.js";
import { invoicePopup, invoiceRecord, paySelected } from "../helpers/payment.js";
import { closeLedger } from "../helpers/manager.js";
import { test, expect } from "../helpers/world.js";

const TITLE = "Overnight guild fee";
const receipts = (page) =>
  page.evaluate(() => game.user.getFlag("adventurers-ledger", "arrivalReceipts") ?? []);
const whispers = (page) =>
  page.evaluate(() =>
    game.messages
      .filter((message) => message.getFlag("adventurers-ledger", "arrival"))
      .map((message) => ({
        recipients: message.whisper,
        ids: message.getFlag("adventurers-ledger", "arrival"),
      })),
  );

async function checkTotal(page) {
  await page.evaluate(async () => {
    await game.modules.get("adventurers-ledger").api.openStatistics();
  });

  const dialog = page.locator(".invoices-personal-statistics");

  await expect(dialog.locator(".invoices-tender-totals")).toContainText("2 Gold");
  await dialog.locator('[data-action="done"]').click();
  await expect(dialog).toHaveCount(0);
}

async function sendTwice(gm, seed) {
  const record = await historyRecord(gm, TITLE);

  for (const count of [2, 3]) {
    await record.locator("[data-invoice-remind]").click();

    const dialog = gm.getByRole("dialog", { name: "Send reminder" });

    await dialog.getByRole("button", { name: "Send reminder" }).click();
    await expect(dialog).toHaveCount(0);
    await expect.poll(() => whispers(gm)).toHaveLength(count);
  }

  const invoice = await invoiceRecord(gm, TITLE);

  expect(await whispers(gm)).toEqual(
    Array(3).fill({ recipients: [seed.payerId], ids: [invoice.id] }),
  );

  const notices = invoice.history.events.filter((row) => row.type === "reminder");

  expect(notices).toHaveLength(2);
  expect(notices[0].alertToken).not.toEqual(notices[1].alertToken);

  // A partial transaction no longer has a pending issue token.
  return [notices[1].alertToken];
}

async function checkStaleLink(payer, gm) {
  await invoicePopup(payer, TITLE).getByRole("button", { name: "Pay full balance" }).click();
  await expect.poll(async () => (await invoiceRecord(gm, TITLE)).status).toBe("paid");
  await closeLedger(payer);
  await payer.locator('#sidebar-tabs [data-tab="chat"]').click();
  await payer.evaluate(() => ui.sidebar.expand());
  await payer.locator("[data-invoice-whisper] [data-notice-view]").first().press("Enter");

  const panel = payer.locator('[data-manager-panel="pending"]:visible');

  await expect(panel).toBeVisible();
  await expect(panel.locator("[data-issued-id],[data-history-open]")).toHaveCount(0);
  await expect(panel).not.toContainText(TITLE);
}

test("Missed reminders acknowledge only the latest notice and keep partial totals and stale links private", async ({
  world,
}) => {
  const { gm, open, rejoin } = world;
  const payer = await open("Payer");
  const other = await open("Bystander");
  const seed = await seedActor(gm, { shared: true });

  await issueOriginalCoins(gm, seed, TITLE, 7);
  await expect.poll(() => receipts(payer)).toHaveLength(1);
  await paySelected(invoicePopup(payer, TITLE), [[/^gp /, 2]]);
  await expect.poll(async () => (await invoiceRecord(gm, TITLE)).status).toBe("partial");
  await checkTotal(gm);
  await payer.goto("about:blank");
  await gm.waitForFunction((userId) => !game.users.get(userId).active, seed.payerId);

  const expected = await sendTwice(gm, seed);

  await checkTotal(gm);
  await rejoin(payer, "Payer");
  await expect(invoicePopup(payer, TITLE).locator("[data-reminder-id]")).toHaveCount(2);
  await expect.poll(() => receipts(payer)).toEqual(expected);
  await checkTotal(payer);
  expect(await receipts(other)).toEqual([]);
  await expect(other.locator("[data-invoice-banner],[data-invoice-whisper]")).toHaveCount(0);
  await expect((await history(other)).getByText("No transactions yet")).toBeVisible();
  await checkStaleLink(payer, gm);
  expect(await receipts(payer)).toEqual(expected);
  expect(await whispers(gm)).toHaveLength(3);
});

async function blockedReminder(gm, change) {
  await click(gm, "remind");

  const dialog = gm.getByRole("dialog", { name: "Send reminder" });
  const draft = dialog.locator("[data-description-saved]");
  const text = await draft.innerText();

  await change();
  await dialog.getByRole("button", { name: "Send reminder" }).click();
  await expect(dialog.locator("[data-reminder-error]")).toContainText("split changed");
  await expect(draft).toHaveText(text);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  expect((await ledger(gm))[0].shared.notices ?? []).toEqual([]);
}

test("A shared reminder keeps its draft and sends nothing after losing ownership or changing role", async ({
  world,
}) => {
  const flow = await setup(world);
  const { gm, partner, seed, other } = flow;

  await send(flow);
  await expect.poll(() => whispers(gm)).toHaveLength(2);
  await partner.goto("about:blank");
  await gm.waitForFunction((userId) => !game.users.get(userId).active, seed.bystanderId);

  const ownership = (level) =>
    gm.evaluate(
      async ({ actorId, userId, level }) => {
        await game.actors.get(actorId).update({ ["ownership." + userId]: level });
      },
      { actorId: other, userId: seed.bystanderId, level },
    );

  await blockedReminder(gm, () => ownership(0));
  await ownership(3);
  await blockedReminder(gm, () =>
    gm.evaluate(async (userId) => {
      await game.users.get(userId).update({ role: CONST.USER_ROLES.GAMEMASTER });
    }, seed.bystanderId),
  );
  expect(await whispers(gm)).toHaveLength(2);
});
