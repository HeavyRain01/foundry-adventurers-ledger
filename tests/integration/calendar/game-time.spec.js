import { captureUI } from "../helpers/evidence.js";
import { historyRecord, issue, seedActor } from "../helpers/invoice.js";
import { openSettings } from "../helpers/manager.js";
import { invoicePopup, invoiceRecord } from "../helpers/payment.js";
import { expect, test } from "../helpers/world.js";

async function reload(gm) {
  await gm.reload();
  await gm.waitForFunction(() => game.ready && canvas.ready);
}

async function selectProvider(gm, provider) {
  await openSettings(gm);
  await gm.getByRole("button", { name: "Game Settings", exact: true }).click();
  const settings = gm.locator("#settings-config");
  await settings.locator('button[data-tab="adventurers-ledger"]').click();
  await settings.locator('[name="adventurers-ledger.gameTimeProvider"]').selectOption(provider);
  await settings.getByRole("button", { name: "Save Changes" }).click();
  await expect(settings).toBeHidden();
}

async function verifyUnregister(gm) {
  const lifecycle = await gm.evaluate(() => {
    const api = game.modules.get("adventurers-ledger").api;
    const remove = api.registerGameTimeProvider({
      id: "fixture:temporary",
      label: "Temporary clock",
      capture: () => null,
    });
    const listed = () =>
      api.listGameTimeProviders().some((provider) => provider.id === "fixture:temporary");
    return [listed(), remove(), listed(), remove()];
  });
  expect(lifecycle).toEqual([true, true, false, false]);
}

function registerExternal(gm, provider) {
  return gm.evaluate((id) => {
    const api = game.modules.get("adventurers-ledger").api;
    return Boolean(
      api.registerGameTimeProvider({
        id,
        label: "Festival clock",
        capture(seconds) {
          if (id.endsWith(":broken")) throw Error("Clock stopped");
          return { calendarId: "festival", calendarLabel: "Festival", display: `Bell ${seconds}` };
        },
      }),
    );
  }, provider);
}

async function configureHarptos(gm) {
  await gm.evaluate(async () => {
    await game.settings.set("dnd5e", "calendar", "harptos");
    await game.settings.set("dnd5e", "calendarConfig", { enabled: true });
    await game.settings.set("dnd5e", "calendarPreferences", {
      visible: true,
      formatters: { date: "monthDayYear", time: "hoursMinutesSeconds" },
    });
  });
  await reload(gm);
}

async function verifyCalendarChange(gm, description, created, info) {
  await gm.evaluate(async () => {
    await game.settings.set("dnd5e", "calendar", "gregorian");
    await game.settings.set("dnd5e", "calendarConfig", { enabled: false });
  });
  await reload(gm);
  expect((await invoiceRecord(gm, description)).history.events[0]).toEqual(created);
  expect(
    await gm.evaluate(() => game.modules.get("adventurers-ledger").api.getGameTime()),
  ).toMatchObject({
    calendarId: "gregorian",
  });
  const row = await historyRecord(gm, description);
  await row.getByText("Status history", { exact: true }).click();
  const issued = row.getByRole("listitem").filter({ hasText: "Issued" });
  await expect(issued.getByText(created.gameTime.display, { exact: false })).toBeVisible();
  await captureUI(gm, info, "dnd5e-calendar-history");
}

test("TX-T01 saves the effective dnd5e calendar and keeps it when the calendar changes", async ({
  world,
}, info) => {
  const { gm, open } = world;
  await configureHarptos(gm);
  const payer = await open("Payer");
  const seed = await seedActor(gm);
  const description = "Harptos charter";
  const date = await gm.locator(".calendar-date").innerText();
  const time = await gm.locator(".calendar-time").innerText();
  const expected = {
    providerId: "adventurers-ledger:dnd5e",
    calendarId: "harptos",
    display: `${date} ${time}`,
  };
  await issue(gm, seed, description, 5);
  const created = (await invoiceRecord(gm, description)).history.events[0];
  expect(created.gameTime).toMatchObject(expected);
  expect(created.timestamp).toBeGreaterThan(0);
  await advanceDnDClock(gm, payer, description, time);
  await verifyCalendarChange(gm, description, created, info);
});

async function advanceDnDClock(gm, payer, description, oldTime) {
  await gm.evaluate(() => game.time.advance(3600));
  await expect(gm.locator(".calendar-time")).not.toHaveText(oldTime);
  const nextDate = await gm.locator(".calendar-date").innerText();
  const nextTime = await gm.locator(".calendar-time").innerText();
  await invoicePopup(payer, description).getByRole("button", { name: "Pay full balance" }).click();
  await expect.poll(() => invoiceRecord(gm, description)).toMatchObject({ status: "paid" });
  const {
    history: { events },
  } = await invoiceRecord(gm, description);
  expect(events.at(-1).gameTime.display).toBe(`${nextDate} ${nextTime}`);
}

async function verifyUnavailableClocks(gm, seed) {
  await selectProvider(gm, "fixture:broken");
  await issue(gm, seed, "Stopped clock charter", 3);
  expect((await invoiceRecord(gm, "Stopped clock charter")).history.events[0]).not.toHaveProperty(
    "gameTime",
  );
  await selectProvider(gm, "fixture:clock");
  await reload(gm);
  await issue(gm, seed, "Unavailable clock charter", 3);
  expect(
    (await invoiceRecord(gm, "Unavailable clock charter")).history.events[0],
  ).not.toHaveProperty("gameTime");
}

test("TX-T02 a GM can select a registered provider and retain an unavailable choice", async ({
  world,
}) => {
  const { gm, open } = world;
  await open("Payer");
  const seed = await seedActor(gm);
  await verifyUnregister(gm);
  await registerExternal(gm, "fixture:clock");
  await registerExternal(gm, "fixture:broken");
  await selectProvider(gm, "fixture:clock");
  await issue(gm, seed, "Festival charter", 3);
  const saved = (await invoiceRecord(gm, "Festival charter")).history.events[0];
  expect(saved.gameTime).toMatchObject({ providerId: "fixture:clock", display: "Bell 0" });
  await verifyUnavailableClocks(gm, seed);
  expect((await invoiceRecord(gm, "Festival charter")).history.events[0]).toEqual(saved);
  await selectProvider(gm, "disabled");
  await reload(gm);
  expect(await gm.evaluate(() => game.settings.get("adventurers-ledger", "gameTimeProvider"))).toBe(
    "disabled",
  );
  expect(
    await gm.evaluate(() => game.modules.get("adventurers-ledger").api.getGameTime()),
  ).toBeNull();
});
