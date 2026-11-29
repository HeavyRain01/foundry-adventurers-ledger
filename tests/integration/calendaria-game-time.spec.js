import { captureUI } from "./helpers/evidence.js";
import { history, issue, seedActor } from "./helpers/invoice.js";
import { invoicePopup, invoiceRecord } from "./helpers/payment.js";
import { expect, test } from "./helpers/world.js";

test.use({ withCalendaria: true });
test.skip(
  !process.env.E2E_FOUNDRY_CALENDARIA || !process.env.E2E_FOUNDRY_ATLAS,
  "Set the pinned Calendaria and 3DS:ATLAS fixture paths.",
);

async function setCalendar(gm, calendarId) {
  expect(
    await gm.evaluate((id) => globalThis.CALENDARIA.api.setActiveCalendar(id), calendarId),
  ).toBe(true);
}

async function changeCalendar(gm, payer, description) {
  await gm.evaluate(() => globalThis.CALENDARIA.api.advanceTime({ hour: 2 }));
  await setCalendar(gm, "harptos");
  await invoicePopup(payer, description).getByRole("button", { name: "Pay full balance" }).click();
  await expect.poll(() => invoiceRecord(gm, description)).toMatchObject({ status: "paid" });
  const updated = (await invoiceRecord(gm, description)).history.events.at(-1);
  expect(updated.gameTime).toMatchObject({
    providerId: "adventurers-ledger:calendaria",
    calendarId: "harptos",
    display: expect.stringMatching(/02:00:00$/),
  });
  return updated;
}

async function disableCalendar(gm, seed) {
  await gm.evaluate(async () => {
    await game.settings.set("core", "moduleConfiguration", { "adventurers-ledger": true });
  });
  await gm.reload();
  await gm.waitForFunction(
    () => game.ready && canvas.ready && !game.modules.get("calendaria").active,
  );
  const description = "Charter after Calendaria";
  await issue(gm, seed, description, 3);
  const created = (await invoiceRecord(gm, description)).history.events[0];
  expect(created.timestamp).toBeGreaterThan(0);
  expect(created).not.toHaveProperty("gameTime");
}

async function verifyIncompatibleVersion(gm) {
  const captured = await gm.evaluate(async () => {
    await game.settings.set(
      "adventurers-ledger",
      "gameTimeProvider",
      "adventurers-ledger:calendaria",
    );
    const calendarModule = game.modules.get("calendaria");
    const version = calendarModule.version;
    calendarModule.updateSource({ version: "1.4.10" });
    try {
      return game.modules.get("adventurers-ledger").api.getGameTime();
    } finally {
      calendarModule.updateSource({ version });
    }
  });
  expect(captured).toBeNull();
}

test("TX-T03 records Calendaria snapshots across advance, calendar switch, and disablement", async ({
  world,
}, info) => {
  const { gm, open } = world;
  await gm.waitForFunction(() => globalThis.CALENDARIA?.api.getActiveCalendar());
  await setCalendar(gm, "gregorian");
  const payer = await open("Payer");
  const seed = await seedActor(gm);
  const description = "Calendar charter";
  await issue(gm, seed, description, 5);
  const first = (await invoiceRecord(gm, description)).history.events[0];
  expect(first.gameTime).toMatchObject({
    providerId: "adventurers-ledger:calendaria",
    calendarId: "gregorian",
    display: expect.stringMatching(/00:00:00$/),
  });
  const updated = await changeCalendar(gm, payer, description);
  expect(updated.timestamp).toBeGreaterThanOrEqual(first.timestamp);
  await verifyIncompatibleVersion(gm);
  await disableCalendar(gm, seed);
  const { events } = (await invoiceRecord(gm, description)).history;
  expect(events[0]).toEqual(first);
  expect(events.at(-1)).toEqual(updated);
  const row = (await history(gm)).locator("article").filter({ hasText: description });
  await row.getByText("Status history", { exact: true }).click();
  const fulfilled = row.getByRole("listitem").filter({ hasText: "Fulfilled" });
  await expect(fulfilled.getByText(/Game time.*Harptos.*Calendaria/)).toBeVisible();
  await captureUI(gm, info, "calendaria-saved-history");
});
