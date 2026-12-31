import { expect, test } from "../helpers/world.js";
import { seedActor } from "../helpers/invoice.js";
import { mixedQuote, invoiceRecord } from "../helpers/payment.js";
import { openManager } from "../helpers/manager.js";

test.skip(!process.env.E2E_FOUNDRY_SF2E, "Set the SF2e system fixture path.");

test("SF2e captures the native calendar when the toolbar is hidden", async ({ world: { gm } }) => {
  const snapshot = await gm.evaluate(async () => {
    await game.settings.set("sf2e", "worldClock", {
      ...game.settings.get("sf2e", "worldClock"),
      worldCreatedOn: "2020-06-02T03:04:05Z",
      showClockButton: false,
      dateTheme: "AG",
      timeConvention: 24,
    });

    const clock = game.pf2e.worldClock;
    const api = game.modules.get("adventurers-ledger").api;

    return {
      actual: api.getGameTime(),
      expected: clock.dateAsString + " " + clock.timeAsString,
      available: api
        .listGameTimeProviders()
        .filter((entry) => entry.available)
        .map((entry) => entry.id),
    };
  });

  expect(snapshot.available).toEqual(["adventurers-ledger:sf2e"]);
  expect(snapshot.actual).toMatchObject({
    providerId: "adventurers-ledger:sf2e",
    providerLabel: "SF2e world clock",
    calendarId: "AG",
    worldSeconds: 0,
    display: snapshot.expected,
  });
  await checkReportDates(gm);
});

async function checkReportDates(gm) {
  const ledger = await openManager(gm);

  await ledger.getByRole("button", { name: "Statistics", exact: true }).click();
  await ledger.getByLabel("Date range").selectOption("custom");

  const editor = ledger.getByRole("dialog", { name: "Custom date range" });

  await editor.getByLabel("From", { exact: true }).fill("15 pha");
  await expect(editor.getByRole("option", { name: /15 Pharast 320/ })).toBeVisible();
  await editor.getByRole("button", { name: "Cancel" }).click();
  expect(await gm.evaluate(() => game.time.worldTime)).toBe(0);
}

test("SF2e schedules a credit charge at the first due minute", async ({ world: { gm } }) => {
  const title = "Berth reservation";
  const form = await mixedQuote(gm, await seedActor(gm), title, [["Credits", 3]]);
  const panel = form.locator("xpath=ancestor::*[@data-transaction][1]");

  await panel.getByRole("radio", { name: "Schedule once" }).check();
  await panel.locator("[data-clock]").fill("12:15");
  await form.getByRole("button", { name: "Review transaction" }).click();
  await gm.getByRole("button", { name: "Schedule delivery" }).click();

  const timer = () =>
    gm.evaluate(
      async () => (await game.modules.get("adventurers-ledger").api.listSeries())[0]?.timer,
    );

  await expect.poll(timer).toBeTruthy();

  const { key, due } = await timer();

  expect(JSON.parse(key)[0]).toBe("adventurers-ledger:sf2e");
  await gm.evaluate((seconds) => game.time.advance(seconds), Math.ceil(due) - 1);
  expect(await invoiceRecord(gm, title)).toBeNull();
  await gm.evaluate(() => game.time.advance(1));
  await expect
    .poll(() => invoiceRecord(gm, title))
    .toMatchObject({
      history: {
        events: [
          expect.objectContaining({
            gameTime: expect.objectContaining({ providerId: "adventurers-ledger:sf2e" }),
          }),
        ],
      },
    });
});
