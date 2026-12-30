import { expect, test } from "../helpers/world.js";
import { compose, seedActor } from "../helpers/invoice.js";
import { chooseRecipient } from "../helpers/recipients.js";
import { openManager } from "../helpers/manager.js";
import { capture } from "../helpers/schedule-grid.js";

const series = (gm) => gm.evaluate(() => game.modules.get("adventurers-ledger").api.listSeries());
const invoices = (gm) =>
  gm.evaluate(() => game.modules.get("adventurers-ledger").api.listInvoices());

async function book(gm, seed, group = false) {
  const form = await compose(gm, { ...seed, description: "Stable and feed", amount: 3 });
  const host = form.locator("xpath=ancestor::*[@data-transaction][1]");

  if (group) await chooseRecipient(host, seed.actorId, seed.bystanderId);
  await host.getByRole("radio", { name: "Schedule once" }).check();
  await form.getByRole("button", { name: "Review transaction" }).click();
  await gm.getByRole("button", { name: "Schedule delivery" }).click();
  await expect.poll(() => series(gm)).toHaveLength(1);

  return (await series(gm))[0];
}

async function changeOwner(gm, actorId, userId, eligible) {
  await gm.evaluate(
    ({ actorId, userId, eligible }) =>
      game.actors.get(actorId).update({
        ["ownership." + userId]: eligible
          ? CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER
          : CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE,
      }),
    { actorId, userId, eligible },
  );
}

test("a missing scheduled recipient blocks Save and leaves the original series intact", async ({
  world,
}, info) => {
  const { gm } = world;
  const seed = await seedActor(gm);
  const original = await book(gm, seed);

  await changeOwner(gm, seed.actorId, seed.payerId, false);

  const app = await openManager(gm);

  await app.getByRole("button", { name: "Schedules", exact: true }).click();

  const pane = app.locator('[data-manager-panel="series"]:visible');

  await pane.locator("[data-schedule-open]").click();
  await pane.getByRole("button", { name: "Edit schedule" }).click();
  await expect(gm.locator("#notifications")).toContainText("A saved recipient is unavailable");
  await expect(pane.locator("[data-schedule-save]")).toBeDisabled();
  await expect(pane.locator("[data-recipient-pair]:checked")).toHaveCount(0);
  await capture(pane, 1100, info, "edit");
  expect(await series(gm)).toEqual([original]);
  expect(await invoices(gm)).toEqual([]);
});

test("restoring ownership retries only the missing recipient of a due pair", async ({ world }) => {
  const { gm } = world;
  const seed = await seedActor(gm, { shared: true });
  const original = await book(gm, seed, true);
  const [first, missing] = original.recipients;

  await changeOwner(gm, seed.actorId, missing.recipientId, false);
  await gm.evaluate((due) => game.time.advance(due - game.time.worldTime), original.timer.due);
  await expect.poll(() => invoices(gm)).toHaveLength(1);
  await expect(gm.locator("#notifications")).toContainText(
    "Choose a current player owner of the actor.",
  );

  const [issued] = await invoices(gm);

  expect(issued.snapshot.recipientId).toBe(first.recipientId);
  expect((await series(gm))[0].timer.due).toBe(original.timer.due);
  await changeOwner(gm, seed.actorId, missing.recipientId, true);
  await gm.evaluate(() => game.time.advance(1));
  await expect.poll(async () => (await series(gm))[0].timer.due).toBeNull();

  const delivered = await invoices(gm);

  expect(delivered.map((row) => row.snapshot.recipientId).sort()).toEqual(
    [first.recipientId, missing.recipientId].sort(),
  );
  expect(delivered.find((row) => row.snapshot.recipientId === first.recipientId).id).toBe(
    issued.id,
  );
  expect(new Set(delivered.map((row) => row.snapshot.series.occurrence)).size).toBe(1);
});

async function cancelWithInterruptedNotice(gm, panel) {
  await gm.evaluate(() => {
    const listener = Hooks.on("preCreateChatMessage", (message) => {
      if (!message.content.includes("Schedule cancelled")) return;
      Hooks.off("preCreateChatMessage", listener);

      return false;
    });
  });
  await panel.getByRole("button", { name: "Cancel schedule" }).click();
  await gm
    .locator(".dialog")
    .getByRole("button", { name: "Cancel schedule", exact: true })
    .last()
    .click();
}

function cancellationRecipients(gm) {
  return gm.evaluate(() =>
    game.messages.contents
      .filter((message) => message.content.includes("Schedule cancelled"))
      .map((message) => message.whisper.map((user) => user.id ?? user)),
  );
}

test("retry completes the interrupted private cancellation notice once after reload", async ({
  world,
}) => {
  const { gm } = world;
  const seed = await seedActor(gm);
  const original = await book(gm, seed);
  const app = await openManager(gm);
  const panel = app.locator('[data-manager-panel="series"]:visible');
  const retry = panel.locator('[data-schedule-action="retry"]');

  await app.getByRole("button", { name: "Schedules", exact: true }).click();
  await panel.locator("[data-schedule-open]").click();
  await cancelWithInterruptedNotice(gm, panel);
  await expect(retry).toBeVisible();
  expect((await series(gm))[0].cancelled).toBe(true);
  await gm.reload();
  await gm.waitForFunction(() => game.ready && game.modules.get("adventurers-ledger")?.api);
  await openManager(gm);
  await app.getByRole("button", { name: "Schedules", exact: true }).click();
  await panel.locator('[data-schedule-filter="status"]').selectOption("cancelled");
  await panel.locator("[data-schedule-open]").click();
  await retry.click();
  await expect(retry).toHaveCount(0);
  await gm.evaluate((due) => game.time.advance(due - game.time.worldTime + 1), original.timer.due);
  expect(await invoices(gm)).toHaveLength(0);
  expect(await cancellationRecipients(gm)).toEqual([[seed.payerId]]);
});
