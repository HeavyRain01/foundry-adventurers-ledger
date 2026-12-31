import { expect, test } from "../helpers/world.js";
import { compose, issue, seedActor } from "../helpers/invoice.js";
import { invoicePopup, invoiceRecord } from "../helpers/payment.js";
import { openManager } from "../helpers/manager.js";
import { captureUI } from "../helpers/evidence.js";

const PROVIDER = "adventurers-ledger:simple-calendar-reborn";
const MODULE = "foundryvtt-simple-calendar-reborn";
const LEAP_DAY = Date.UTC(2024, 1, 29, 8, 15, 12) / 1000;

test.use({ withReborn: true });
test.skip(!process.env.E2E_FOUNDRY_REBORN, "Set the Simple Calendar Reborn fixture path.");

function snapshot(page) {
  return page.evaluate(() => game.modules.get("adventurers-ledger").api.getGameTime());
}

async function advance(gm, target) {
  await gm.evaluate((seconds) => game.time.advance(seconds - game.time.worldTime), target);
}

async function mode(gm, value) {
  await gm.evaluate(async (integration) => {
    const api = globalThis.SimpleCalendar.api;
    const calendar = api.getCurrentCalendar();

    calendar.general.gameWorldTimeIntegration = integration;
    await api.configureCalendar(calendar);
  }, value);
  await gm.waitForFunction(
    ([id, setting]) =>
      game.settings.get(id, "calendar-configuration")[0]?.general.gameWorldTimeIntegration ===
      setting,
    [MODULE, value],
  );
}

test("Reborn follows jumps and rewinds and keeps player snapshots on a calendar switch", async ({
  world: { gm, open },
}, info) => {
  await advance(gm, LEAP_DAY);

  const payer = await open("Payer");
  const title = "Leap day ferry";
  const expected = await expectedDate(gm);

  expect(await snapshot(gm)).toMatchObject({
    ...expected,
    providerId: PROVIDER,
    worldSeconds: LEAP_DAY,
  });
  await expect.poll(() => snapshot(payer)).toMatchObject(expected);
  await issue(gm, await seedActor(gm), title, 2);
  await expect(invoicePopup(payer, title)).toContainText(expected.display);
  await captureUI(payer, info, "reborn-calendar-issue");
  await verifySwitch(gm, payer, title, expected);
});

function expectedDate(gm) {
  return gm.evaluate(() => {
    const api = globalThis.SimpleCalendar.api;
    const { id, name } = api.getCurrentCalendar();
    const { date, time } = api.formatTimestamp(game.time.worldTime, "", id);

    return { calendarId: id, calendarLabel: name, display: date + " " + time };
  });
}

async function verifySwitch(gm, payer, title, expected) {
  await advance(gm, LEAP_DAY + 86400);
  await expect
    .poll(() => snapshot(payer))
    .toMatchObject({ worldSeconds: LEAP_DAY + 86400, providerId: PROVIDER });
  await advance(gm, LEAP_DAY);
  await gm.reload();
  await gm.waitForFunction(() => game.ready && canvas.ready);
  await expect.poll(() => snapshot(gm)).toMatchObject(expected);
  await switchCalendar(gm);
  expect((await invoiceRecord(gm, title)).history.events[0].gameTime).toMatchObject(expected);
}

async function switchCalendar(gm) {
  await gm.evaluate(async (id) => {
    const original = globalThis.SimpleCalendar.api.getCurrentCalendar();
    const second = { ...original, name: "Second calendar", id: "second" };

    await game.settings.set(id, "calendar-configuration", [original, second]);
    await game.settings.set(id, "active-calendar", second.id);
  }, MODULE);
  await expect
    .poll(() => snapshot(gm))
    .toMatchObject({ calendarId: "second", calendarLabel: "Second calendar" });
}

test("Reborn honors explicit and automatic selection across clock modes", async ({
  world: { gm },
}) => {
  const select = (value) =>
    gm.evaluate((id) => game.settings.set("adventurers-ledger", "gameTimeProvider", id), value);

  await select(PROVIDER);
  await advance(gm, LEAP_DAY);
  expect(await snapshot(gm)).toMatchObject({ providerId: PROVIDER });
  await mode(gm, "self");
  expect(await snapshot(gm)).toMatchObject({ providerId: PROVIDER });
  await advance(gm, LEAP_DAY + 120);
  expect(await snapshot(gm)).toBeNull();
  await mode(gm, "third-party");
  await advance(gm, LEAP_DAY + 180);
  expect(await snapshot(gm)).toMatchObject({ providerId: PROVIDER, worldSeconds: LEAP_DAY + 180 });
  await mode(gm, "none");
  expect(await snapshot(gm)).toBeNull();
  await select("automatic");
  expect(await snapshot(gm)).toMatchObject({ providerId: "adventurers-ledger:dnd5e" });
});

test("Reborn Statistics suggests leap dates and Cancel leaves the clock alone", async ({
  world: { gm },
}) => {
  await advance(gm, LEAP_DAY);

  const ledger = await openManager(gm);

  await ledger.getByRole("button", { name: "Statistics", exact: true }).click();
  await ledger.getByLabel("Date range").selectOption("custom");

  const editor = ledger.getByRole("dialog", { name: "Custom date range" });

  await editor.getByLabel("From", { exact: true }).fill("29 feb");
  await editor.getByRole("option", { name: "29 February 2024", exact: true }).click();
  await editor.getByRole("button", { name: "Choose From date" }).click();

  const wheel = gm.getByRole("dialog", { name: "Choose From date" });

  await wheel.getByRole("spinbutton", { name: "Year" }).press("ArrowDown");
  await expect(wheel.getByRole("spinbutton", { name: "Day" })).toHaveAttribute(
    "aria-valuenow",
    "28",
  );
  await wheel.getByRole("button", { name: "Cancel" }).click();
  await expect(editor.getByLabel("From", { exact: true })).toHaveValue("29 February 2024");
  await editor.getByRole("button", { name: "Cancel" }).click();
  expect(await snapshot(gm)).toMatchObject({ providerId: PROVIDER, worldSeconds: LEAP_DAY });
});

test("Reborn delivers a scheduled charge on the first due minute", async ({ world: { gm } }) => {
  await advance(gm, LEAP_DAY);

  const title = "Ferry reservation";
  const form = await compose(gm, { ...(await seedActor(gm)), description: title, amount: 2 });
  const panel = form.locator("xpath=ancestor::*[@data-transaction][1]");
  const timer = () =>
    gm.evaluate(
      async () => (await game.modules.get("adventurers-ledger").api.listSeries())[0]?.timer,
    );

  await panel.getByRole("radio", { name: "Schedule once" }).check();
  await panel.locator("[data-clock]").fill("12:15");
  await form.getByRole("button", { name: "Review transaction" }).click();
  await gm.getByRole("button", { name: "Schedule delivery" }).click();
  await expect.poll(timer).toBeTruthy();

  const { key, due } = await timer();

  expect(JSON.parse(key)[0]).toBe(PROVIDER);
  expect(due).toBe(Date.UTC(2024, 2, 1, 12, 15) / 1000);
  await advance(gm, due - 1);
  expect(await invoiceRecord(gm, title)).toBeNull();
  await advance(gm, due);
  await expect.poll(() => invoiceRecord(gm, title)).toBeTruthy();
  expect((await invoiceRecord(gm, title)).history.events[0].gameTime.providerId).toBe(PROVIDER);
});
