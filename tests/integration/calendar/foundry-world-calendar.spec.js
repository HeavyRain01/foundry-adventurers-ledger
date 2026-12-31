import { expect, test } from "../helpers/world.js";
import { compose, issue, seedActor } from "../helpers/invoice.js";
import { invoicePopup, invoiceRecord } from "../helpers/payment.js";
import { closeLedger, openManager, openSettings } from "../helpers/manager.js";
import { captureUI } from "../helpers/evidence.js";

const PROVIDER = "adventurers-ledger:world-calendar";
const DAY = 86400;

function snapshot(page) {
  return page.evaluate(() => game.modules.get("adventurers-ledger").api.getGameTime());
}

async function choose(gm) {
  await openSettings(gm);
  await gm.getByRole("button", { name: "Game Settings", exact: true }).click();

  const settings = gm.locator("#settings-config");

  await settings.locator('button[data-tab="adventurers-ledger"]').click();
  await settings
    .locator('[name="adventurers-ledger.gameTimeProvider"]')
    .selectOption({ label: "Foundry World Calendar" });
  await settings.getByRole("button", { name: "Save Changes" }).click();
  await expect(settings).toBeHidden();
}

async function advance(gm, target) {
  await gm.evaluate((seconds) => game.time.advance(seconds - game.time.worldTime), target);
}

async function select(gm) {
  await gm.evaluate(
    (id) => game.settings.set("adventurers-ledger", "gameTimeProvider", id),
    PROVIDER,
  );
}

async function verifyPlayer(gm, open, expected, info) {
  const payer = await open("Payer");
  const title = "Skyship fare";

  await expect.poll(() => snapshot(payer)).toMatchObject(expected);
  await issue(gm, await seedActor(gm), title, 2);
  await expect(invoicePopup(payer, title)).toContainText(expected.display);
  await captureUI(payer, info, "foundry-world-calendar-invoice");
  await advance(gm, DAY);
  await gm.reload();
  await gm.waitForFunction(() => game.ready && canvas.ready);
  await expect.poll(() => snapshot(gm)).toMatchObject({ providerId: PROVIDER, worldSeconds: DAY });
  expect((await invoiceRecord(gm, title)).history.events[0].gameTime).toMatchObject(expected);
}

async function verifySchedule(gm, seed) {
  const title = "Moonrise fare";
  const form = await compose(gm, { ...seed, description: title, amount: 2 });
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
  expect(due).toBe(33 * DAY + 12 * 3600 + 15 * 60);
  await advance(gm, due - 1);
  expect(await invoiceRecord(gm, title)).toBeNull();
  await advance(gm, due);
  await expect.poll(() => invoiceRecord(gm, title)).toBeTruthy();
  expect((await invoiceRecord(gm, title)).history.events[0].gameTime.providerId).toBe(PROVIDER);
}

async function checkWheel(gm, prefix, expected) {
  const ledger = await openManager(gm);

  await ledger.getByRole("button", { name: "Statistics", exact: true }).click();
  await ledger.getByLabel("Date range").selectOption("custom");

  const editor = ledger.getByRole("dialog", { name: "Custom date range" });

  await editor.getByLabel("From", { exact: true }).fill(prefix);
  await editor.getByRole("option", { name: expected, exact: true }).click();
  await editor.getByRole("button", { name: "Choose From date" }).click();

  const wheel = gm.getByRole("dialog", { name: "Choose From date" });
  const day = wheel.getByRole("spinbutton", { name: "Day" });

  await expect(day).toHaveAttribute("aria-valuenow", "1");
  await day.press("Escape");
  await editor.getByRole("button", { name: "Cancel" }).click();
}

const modules = [
  {
    name: "Simple Timekeeping",
    path: process.env.E2E_FOUNDRY_TIMEKEEPING,
    options: { withTimekeeping: true },
    display: "2 Alturiak 1 08:15:12",
    prefix: "1 midw",
    date: "1 Midwinter 1",
  },
  {
    name: "Mini Calendar",
    path: process.env.E2E_FOUNDRY_MINI_CALENDAR,
    options: { withMini: true },
    display: "2 February 0 08:15:12",
    prefix: "1 feb",
    date: "1 February 0",
  },
];

for (const fixture of modules) {
  test.describe(fixture.name, () => {
    test.skip(!fixture.path, "Set the world calendar module fixture.");
    test.use(fixture.options);

    test("explicit Foundry choice keeps the player snapshot after rewind and reload", async ({
      world: { gm, open },
    }, info) => {
      expect((await snapshot(gm))?.providerId).not.toBe(PROVIDER);
      await choose(gm);
      await advance(gm, 32 * DAY + 8 * 3600 + 15 * 60 + 12);

      const expected = { providerId: PROVIDER, display: fixture.display };

      expect(await snapshot(gm)).toMatchObject(expected);
      await verifyPlayer(gm, open, expected, info);
    });

    test("Foundry dates use the month after a boundary and schedule by world seconds", async ({
      world: { gm },
    }) => {
      const seed = await seedActor(gm);

      await select(gm);
      await advance(gm, 32 * DAY);
      await checkWheel(gm, fixture.prefix, fixture.date);
      expect(await snapshot(gm)).toMatchObject({ providerId: PROVIDER, worldSeconds: 32 * DAY });
      await closeLedger(gm);
      await verifySchedule(gm, seed);
    });
  });
}

test.describe("Simple Timekeeping on Harptos", () => {
  test.skip(!process.env.E2E_FOUNDRY_TIMEKEEPING, "Set the Simple Timekeeping fixture.");
  test.use({ withTimekeeping: true });
  test("Shieldmeet is a leap-only date and player restrictions stop capture", async ({
    world: { gm },
  }) => {
    await select(gm);
    await advance(gm, (3 * 365 + 213) * DAY);
    expect(await snapshot(gm)).toMatchObject({ display: "1 Shieldmeet 4 00:00:00" });
    await checkWheel(gm, "1 shie", "1 Shieldmeet 4");
    await gm.evaluate(async () => {
      const config = game.settings.get("simple-timekeeping", "configuration");

      await game.settings.set("simple-timekeeping", "configuration", {
        ...config,
        playerTimeDetail: "timeOfDay",
      });
    });
    expect(await snapshot(gm)).toBeNull();
  });
});

test.describe("Mini Calendar with Pathfinder", () => {
  test.skip(
    !process.env.E2E_FOUNDRY_MINI_CALENDAR || !process.env.E2E_FOUNDRY_PF2E,
    "Set Mini Calendar and Pathfinder fixtures.",
  );
  test.use({ systemId: "pf2e", withMini: true });
  test("the synchronized epoch applies once and preserves the native automatic choice", async ({
    world: { gm },
  }) => {
    expect((await snapshot(gm)).providerId).toBe("adventurers-ledger:pf2e");
    await select(gm);

    const data = await gm.evaluate(() => {
      const calendar = game.time.calendar;
      const date = calendar.timeToComponents(game.time.worldTime);
      const month = game.i18n.localize(calendar.months.values[date.month].name);

      return {
        year: date.year,
        day: date.dayOfMonth + 1,
        month,
        epoch: game.pf2e.worldClock.worldCreatedOn.year,
      };
    });

    expect(data.year).toBe(data.epoch + 2700);
    expect((await snapshot(gm)).display).toContain([data.day, data.month, data.year].join(" "));
    await checkWheel(gm, "1 " + data.month.slice(0, 3), "1 " + data.month + " " + data.year);
    expect(await gm.evaluate(() => game.time.worldTime)).toBe(0);
  });
});
