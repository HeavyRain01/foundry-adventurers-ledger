import { test, expect } from "../helpers/world.js";
import { compose, historyRecord, seedActor } from "../helpers/invoice.js";
import { readInvoices } from "../helpers/issuance.js";
import { chooseRecipient } from "../helpers/recipients.js";

async function messages(gm) {
  return gm.evaluate(() =>
    game.messages
      .map((message) => message.getFlag("adventurers-ledger", "arrival"))
      .filter(Boolean),
  );
}

test("A scheduled batch waits for issue and groups two actors in one player's Pending pane", async ({
  world,
}) => {
  const { gm, open } = world;
  const payer = await open("Payer");

  await schedulePair(gm);

  const series = () => gm.evaluate(() => game.modules.get("adventurers-ledger").api.listSeries());

  await expect.poll(series).toHaveLength(1);
  expect(await messages(gm)).toHaveLength(0);
  expect(await readInvoices(gm)).toHaveLength(0);

  const [delivery] = await series();

  await gm.evaluate((due) => game.time.advance(due - game.time.worldTime + 1), delivery.timer.due);
  await expect.poll(() => readInvoices(gm)).toHaveLength(2);
  await expect(
    payer.locator('[data-manager-panel="pending"]:visible [data-history-open]'),
  ).toHaveCount(2);
  await expect
    .poll(() => messages(gm))
    .toEqual([expect.arrayContaining((await readInvoices(gm)).map((row) => row.id))]);
  await expect(payer.locator("[data-invoice-banner], [data-issued-id]")).toHaveCount(0);
  await payer.reload();
  await payer.waitForFunction(() => game.ready);
  await expect(payer.locator("[data-invoice-banner], .invoices-workspace")).toHaveCount(0);
  expect(await messages(gm)).toHaveLength(1);
});

async function schedulePair(gm) {
  const first = await seedActor(gm);
  const other = await seedActor(gm);
  const draft = await compose(gm, { ...first, description: "Guild passage", amount: 5 });

  await chooseRecipient(draft, other.actorId, other.payerId);
  await draft.getByRole("radio", { name: "Schedule once" }).check();
  await draft.locator("[data-clock]").fill("12:15");
  await draft.locator("[data-player-alert] input[value=open]").check();
  await draft.locator("[data-custom-preview]").click();
  await gm.locator(".invoices-review-page [data-action=issue]").click();
}

test("An offline player sees a missed notification once then opens a single invoice", async ({
  world,
}) => {
  const { gm, open } = world;
  const seed = await seedActor(gm);
  const draft = await compose(gm, { ...seed, description: "Missed toll", amount: 5 });

  await draft.locator("[data-direct-delivery]").click();
  await expect.poll(() => messages(gm)).toHaveLength(1);

  const payer = await open("Payer");
  const banner = payer.locator("[data-invoice-banner]");

  await expect(banner).toBeVisible();
  await expect(payer.locator(".invoices-workspace")).toHaveCount(0);
  await banner.locator("[data-notice-view]").click();
  await expect(
    payer.locator('[data-manager-panel="pending"]:visible [data-issued-id] h2'),
  ).toHaveText("Missed toll");
  await expect(payer.locator("[data-manager-panel]:visible")).toHaveCount(1);
  await expect.poll(() => receipts(payer)).toHaveLength(1);
  await payer.reload();
  await payer.waitForFunction(() => game.ready);
  await payer.locator("[data-invoice-manager]").click();
  await expect(payer.locator("[data-manager-panel]:visible")).toHaveCount(1);
  await expect(payer.locator("[data-pane-destination][value=invoice]")).toHaveCount(0);
  await expect(
    payer.locator('[data-manager-panel="pending"]:visible [data-history-open]'),
  ).toHaveCount(1);
  await expect(banner).toHaveCount(0);
  await expect.poll(() => messages(gm)).toHaveLength(1);
});

test("Notify only shows a fresh reminder after the original alert is dismissed", async ({
  world,
}) => {
  const { gm, open } = world;
  const payer = await open("Payer");
  const seed = await seedActor(gm);
  const draft = await compose(gm, { ...seed, description: "Market dues", amount: 5 });

  await draft.locator("[data-direct-delivery]").click();

  const banner = payer.locator("[data-invoice-banner]");

  await banner.locator("[data-notice-dismiss]").click();
  await expect.poll(() => receipts(payer)).toHaveLength(1);

  const record = await historyRecord(gm, "Market dues");

  await record.locator("[data-invoice-remind]").click();

  const form = gm.getByRole("dialog", { name: "Send reminder" });

  await form.getByRole("button", { name: "Send reminder" }).click();
  await expect(banner).toContainText("Transaction reminder");
  await expect(payer.locator(".invoices-workspace")).toHaveCount(0);
  await expect.poll(() => receipts(payer)).toHaveLength(2);
  await expect.poll(() => messages(gm)).toHaveLength(2);
  await banner.locator("[data-notice-view]").click();
  await expect(payer.locator("[data-invoice-reminders] summary")).toHaveText("Reminders (1)");
});

function receipts(page) {
  return page.evaluate(() => game.user.getFlag("adventurers-ledger", "arrivalReceipts") ?? []);
}

test("Open Ledger catches up a shared invoice after a player goes offline", async ({ world }) => {
  const { gm, open, rejoin } = world;
  const player = await open("Payer");
  const seed = await seedActor(gm);
  const other = await seedActor(gm);

  await player.goto("about:blank");
  await gm.waitForFunction((id) => !game.users.get(id).active, seed.payerId);

  const draft = await compose(gm, { ...seed, description: "Shared passage", amount: 10 });

  await chooseRecipient(draft, other.actorId, other.payerId);
  await draft.locator('[data-delivery="shared"]').click();
  await draft.locator("[data-player-alert] input[value=open]").check();
  await draft.locator("[data-custom-preview]").click();
  await gm.locator(".invoices-review-page [data-action=issue]").click();
  await expect.poll(() => messages(gm)).toHaveLength(1);
  await rejoin(player, "Payer");
  await expect(player.locator("[data-shared-root] h2")).toHaveText("Shared passage");
  await expect(player.locator("[data-manager-panel]:visible")).toHaveCount(1);
  await expect(player.locator("[data-invoice-banner]")).toHaveCount(0);
  await expect.poll(() => receipts(player)).toHaveLength(1);
  await expect.poll(() => messages(gm)).toHaveLength(1);
  await offlineReminder(world, player, seed.payerId);
});

async function offlineReminder({ gm, rejoin }, player, id) {
  await player.goto("about:blank");
  await gm.waitForFunction((user) => !game.users.get(user).active, id);
  await gm.locator('[data-shared-root] [data-shared-action="remind"]').click();

  const form = gm.getByRole("dialog", { name: "Send reminder" });

  await form.getByRole("button", { name: "Send reminder" }).click();
  await expect.poll(() => messages(gm)).toHaveLength(2);
  await rejoin(player, "Payer");
  await expect(player.locator("[data-shared-root] h2")).toHaveText("Shared passage");
  await expect(player.locator("[data-invoice-reminders] .invoices-reminder-notice")).toHaveCount(1);
  await expect.poll(() => receipts(player)).toHaveLength(2);
  await expect(player.locator("[data-invoice-banner]")).toHaveCount(0);
}
