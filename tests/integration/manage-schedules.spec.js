import {
  capture,
  verifyGrid,
  verifyIssuedOnce,
  openServiceCard,
  seedManualCards,
  checkLinkedHistory,
} from "./helpers/schedule-grid.js";
import { checkScheduleHeader } from "./helpers/sticky-actions.js";
import { openComposePane } from "./helpers/compose-pane.js";
import { selectEntry } from "./helpers/catalog-choice.js";
import { seedEffect, seedServices } from "./helpers/service-list.js";
import { expect, test } from "./helpers/world.js";
import { compose, seedActor } from "./helpers/invoice.js";
import { openManager } from "./helpers/manager.js";
import { chooseRecipient } from "./helpers/recipients.js";

async function schedule(gm, seed) {
  const form = await compose(gm, { ...seed, description: "Stable and feed", amount: 3 });
  const host = form.locator("xpath=ancestor::*[@data-transaction][1]");
  await host.getByRole("radio", { name: "Recurring", exact: true }).check();
  await host.getByRole("radio", { name: "Weekly", exact: true }).check();
  await host
    .locator("[data-date=first] input")
    .fill(await host.locator("[data-date=second] input").inputValue());
  await form.getByRole("button", { name: "Review transaction" }).click();
  await gm.getByRole("button", { name: "Schedule delivery" }).click();
  await expect.poll(() => series(gm)).toHaveLength(1);
}
const series = (gm) => gm.evaluate(() => game.modules.get("adventurers-ledger").api.listSeries());
async function edit(panel, seed, info) {
  await panel.getByRole("button", { name: "Edit schedule" }).click();
  await expect(panel.locator("[name=title]")).toHaveValue("Stable and feed");
  await expect(panel.getByRole("radio", { name: "Recurring", exact: true })).toBeDisabled();
  await checkScheduleHeader(panel, info);
  await expect(panel.locator("[data-transaction-source] input:checked")).toBeDisabled();
  await expect(panel.locator("[data-catalog-prices] [data-currency-amount]").first()).toHaveValue(
    "3",
  );
  await chooseRecipient(panel, seed.actorId, seed.bystanderId);
  await panel.locator("[name=title]").fill("Winter stabling");
  await panel.locator("[data-catalog-prices] [data-currency-amount]").first().fill("4");
  await panel.getByRole("button", { name: "Save and notify" }).click();
  await expect(panel.getByRole("heading", { name: "Winter stabling" })).toBeVisible();
}
test("GM edits scheduled recipients and terms, issues early and cancels future installments", async ({
  world,
}, info) => {
  const { gm, open } = world,
    seed = await seedActor(gm, { shared: true }),
    payer = await open("Payer");
  await schedule(gm, seed);
  const [before] = await series(gm),
    app = await openManager(gm);
  await gm.evaluate(seedManualCards, before.id);
  await app.getByRole("button", { name: "Schedules", exact: true }).click();
  const panel = app.locator('[data-manager-panel="series"]');
  await verifyGrid(panel, info);
  await panel.getByRole("button", { name: /Stable and feed/ }).click();
  for (const w of [1628, 828, 412]) await capture(panel, w, info, "detail");
  await edit(panel, seed, info);
  await privateNotice(payer, "Schedule updated");
  await issueAndCancel(panel, gm, before);
  await privateNotice(payer, "Schedule cancelled");
  await panel.locator("[data-card-collection]").click();
  await expect(
    panel.locator("[data-schedule-open]").filter({ hasText: "Winter stabling" }),
  ).toHaveCount(0);
  await panel.locator('[data-schedule-filter="status"]').selectOption("cancelled");
  await expect(panel.locator("[data-schedule-open]")).toHaveText("Winter stabling");
});

async function issueAndCancel(panel, gm, before) {
  await panel.getByRole("button", { name: "Issue now" }).click();
  await gm
    .locator(".dialog")
    .getByRole("button", { name: "Issue now", exact: true })
    .last()
    .click();
  const current = async () => (await series(gm)).find((record) => record.id === before.id);
  await expect.poll(async () => (await current()).timer.due).toBeGreaterThan(before.timer.due);
  await checkLinkedHistory(panel, gm, before.id);
  await panel.getByRole("button", { name: "Cancel schedule" }).click();
  await gm
    .locator(".dialog")
    .getByRole("button", { name: "Cancel schedule", exact: true })
    .last()
    .click();
  await expect.poll(async () => (await current()).cancelled).toBe(true);
  await gm.evaluate(
    (due) => game.time.advance(due - game.time.worldTime),
    before.timer.due + 1000000,
  );
  expect(
    await gm.evaluate(
      async () => (await game.modules.get("adventurers-ledger").api.listInvoices()).length,
    ),
  ).toBe(2);
}

test("Edit a scheduled Service with saved inputs, price additions and rewards", async ({
  world,
}, info) => {
  const gm = world.gm,
    seed = await seedActor(gm);
  await seedEffect(gm, seed.actorId);
  await seedServices(gm, seed.actorId);
  const pane = await openComposePane(gm);
  await pane.getByRole("radio", { name: "Service quote" }).check();
  await selectEntry(pane, "Service", /^Courier /);
  await chooseRecipient(pane, seed.actorId, seed.payerId);
  await pane.getByLabel("parcel", { exact: true }).fill("2");
  await pane.locator("[data-catalog-prices] [data-currency-amount]").first().fill("5");
  await pane.locator("[data-rewards] [data-currency-amount]").first().fill("1");
  await pane.getByRole("radio", { name: "Schedule once" }).check();
  await pane.getByRole("button", { name: "Review transaction" }).click();
  await gm.getByRole("button", { name: "Schedule delivery" }).click();
  await expect.poll(() => series(gm)).toHaveLength(1);
  const app = await openManager(gm);
  await app.getByRole("button", { name: "Schedules", exact: true }).click();
  const panel = app.locator('[data-manager-panel="series"]');
  await openServiceCard(panel, info);
  await editService(panel);
  await verifyIssuedOnce(panel, gm, app, info);
});
test.describe("Calendaria schedule management", () => {
  test.use({ withCalendaria: true });
  test("Hourly schedule reuses one note across a jump and retires it on cancellation", async ({
    world,
  }) => {
    await verifyHourly(world.gm);
  });
});

function calendarNotes(gm, saved) {
  return gm.evaluate(
    (seriesId) =>
      globalThis.CALENDARIA.api
        .getAllNotes()
        .filter((note) => note.flagData.subjects?.includes("JournalEntry." + seriesId))
        .map((note) => ({
          id: note.id,
          due: globalThis.CALENDARIA.api.dateToTimestamp(note.flagData.startDate),
        })),
    saved.id,
  );
}

async function verifyHourly(gm) {
  const seed = await seedActor(gm);
  await gm.evaluate(() => globalThis.CALENDARIA.api.setActiveCalendar("gregorian"));
  const pane = await compose(gm, { ...seed, description: "Gate toll", amount: 1 });
  const host = pane.locator("xpath=ancestor::*[@data-transaction][1]");
  await host.getByRole("radio", { name: "Recurring", exact: true }).check();
  await host.getByRole("radio", { name: "Hourly", exact: true }).check();
  await host
    .locator("[data-date=first] input")
    .fill(await host.locator("[data-date=second] input").inputValue());
  await pane.getByRole("button", { name: "Review transaction" }).click();
  await gm.getByRole("button", { name: "Schedule delivery" }).click();
  await expect.poll(async () => (await series(gm))[0]?.trigger?.noteId).toBeTruthy();
  const [saved] = await series(gm);
  const notes = () => calendarNotes(gm, saved);
  await gm.evaluate((due) => game.time.advance(due + 10801 - game.time.worldTime), saved.timer.due);
  await expect.poll(notes).toEqual([{ id: saved.trigger.noteId, due: saved.timer.due + 14400 }]);
  const app = await openManager(gm);
  await app.getByRole("button", { name: "Schedules", exact: true }).click();
  const panel = app.locator('[data-manager-panel="series"]');
  await panel.locator("[data-schedule-open]").click();
  await panel.getByRole("button", { name: "Cancel schedule" }).click();
  await gm
    .locator(".dialog")
    .getByRole("button", { name: "Cancel schedule", exact: true })
    .last()
    .click();
  await expect.poll(notes).toEqual([]);
}

async function editService(panel) {
  await panel.getByRole("button", { name: "Edit schedule" }).click();
  await expect(panel.getByRole("radio", { name: "Schedule once" })).toBeDisabled();
  await expect(panel.getByLabel("parcel", { exact: true })).toHaveValue("2");
  await expect(panel.locator("[data-rewards] [data-currency-amount]").first()).toHaveValue("1");
  await expect(panel.locator("[data-catalog-prices] [data-currency-amount]").first()).toHaveValue(
    "5",
  );
  await panel.getByLabel("parcel", { exact: true }).fill("3");
  await panel.getByRole("button", { name: "Save and notify" }).click();
  await expect(panel.getByRole("button", { name: "Issue now" })).toBeVisible();
}

async function privateNotice(payer, status) {
  await expect
    .poll(() =>
      payer.evaluate(
        (label) =>
          game.messages.contents.some(
            (message) =>
              message.whisper.includes(game.user.id) &&
              message.content.includes(label) &&
              message.content.includes("Winter stabling"),
          ),
        status,
      ),
    )
    .toBe(true);
}
