import { openComposePane } from "./helpers/compose-pane.js";
import { checkPresets, checkCustom, captureSchedule } from "./helpers/schedule.js";
import { expect, test } from "./helpers/world.js";
import { compose, seedActor, sendOneOff } from "./helpers/invoice.js";
import { chooseRecipient } from "./helpers/recipients.js";
import { selectEntry } from "./helpers/catalog-choice.js";
import { seedEffect, seedServices } from "./helpers/service-list.js";

const invoices = (gm) =>
  gm.evaluate(async () => (await game.modules.get("adventurers-ledger").api.listInvoices()).length);
const timer = (gm) =>
  gm.evaluate(
    async () => (await game.modules.get("adventurers-ledger").api.listSeries())[0]?.timer,
  );
const advance = (gm, due) =>
  gm.evaluate((target) => game.time.advance(target - game.time.worldTime), due);

async function booking(gm, seed, description) {
  const form = await compose(gm, { ...seed, description });

  await form.locator("[data-catalog-prices] [data-currency-label]:visible").first().fill("1");

  return form;
}

async function confirm(form) {
  await form.getByRole("button", { name: "Review transaction" }).click();
  await form.page().getByRole("button", { name: "Schedule delivery" }).click();
  await expect.poll(() => timer(form.page())).toBeTruthy();
}

async function verifyOnce(gm, info) {
  const seed = await seedActor(gm, { shared: true });
  const form = await booking(gm, seed, "Booking");

  await chooseRecipient(form, seed.actorId, seed.bystanderId);

  const panel = form.locator("xpath=ancestor::*[@data-transaction][1]");

  await panel.getByRole("radio", { name: "Schedule once" }).check();
  await expect(panel.locator("[data-presets]")).toBeHidden();
  await panel.locator("[data-clock]").fill("12:15");
  await panel
    .locator(".invoices-transaction__settings")
    .screenshot({ path: info.outputPath("once.png") });
  await confirm(form);

  const { due } = await timer(gm);

  await expect.poll(() => invoices(gm)).toBe(0);
  await advance(gm, due - 1);
  await expect.poll(() => invoices(gm)).toBe(0);
  await advance(gm, due + 60);
  await expect.poll(() => invoices(gm)).toBe(2);
  await expect.poll(async () => (await timer(gm)).due).toBeNull();
  await gm.reload();
  await gm.waitForFunction(() => game.ready && game.modules.get("adventurers-ledger")?.api);
  await advance(gm, due + 86400);
  expect(await invoices(gm)).toBe(2);
}

test("D&D one-off delivers once per recipient across a jump and reload", async ({
  world,
}, info) => {
  await verifyOnce(world.gm, info);
});

test("D&D recurring Service preserves terms and resumes with its clock", async ({ world }) => {
  const { gm } = world;
  const seed = await seedActor(gm);

  await seedEffect(gm, seed.actorId);
  await seedServices(gm, seed.actorId);

  const form = await openComposePane(gm);

  await form.getByRole("radio", { name: "Service quote" }).check();
  await selectEntry(form, "Service", /^Courier /);
  await chooseRecipient(form, seed.actorId, seed.payerId);
  await form.getByLabel("parcel", { exact: true }).fill("2");
  await form.getByRole("radio", { name: "Recurring", exact: true }).check();
  await form.getByRole("radio", { name: "Hourly", exact: true }).check();
  await form
    .locator("[data-date=first] input")
    .fill(await form.locator("[data-date=second] input").inputValue());
  await confirm(form);

  const { due } = await timer(gm);

  await gm.evaluate(() => game.settings.set("adventurers-ledger", "gameTimeProvider", "disabled"));
  await advance(gm, due + 10);
  expect(await invoices(gm)).toBe(0);
  await gm.evaluate(() => game.settings.set("adventurers-ledger", "gameTimeProvider", "automatic"));
  await expect.poll(() => invoices(gm)).toBe(1);
  await expect.poll(async () => (await timer(gm)).due).toBe(due + 3600);
  await advance(gm, due + 3600);
  await expect.poll(() => invoices(gm)).toBe(2);
  await verifyCourier(gm);
});

test.describe("PF2e", () => {
  test.skip(!process.env.E2E_FOUNDRY_PF2E, "Set the PF2e system fixture path.");
  test.use({ systemId: "pf2e" });
  test("calendar presets and inferred intervals use the world clock", async ({ world }) => {
    const { gm } = world;
    const seed = await seedActor(gm);
    const form = await booking(gm, seed, "Lodging");
    const panel = form.locator("xpath=ancestor::*[@data-transaction][1]");

    await panel.getByRole("radio", { name: "Recurring", exact: true }).check();

    const first = panel.locator("[data-date=first] input");

    await first.fill("5000-01-31");
    await checkPresets(panel);
    await checkCustom(panel);
    await first.fill("5000-01-31");
    await panel.locator("[data-date=second] input").fill("5000-02-28");
    await panel.getByLabel("Repeat as").selectOption("monthEnd");
    await expect(panel.locator("[data-schedule-summary]")).toContainText("31");
    await confirm(form);

    const { due } = await timer(gm);
    // PF2e's epoch includes milliseconds, but Foundry advances in whole seconds.
    const firstDueSecond = Math.ceil(due);

    expect(await advance(gm, firstDueSecond - 1)).toBeLessThan(due);
    expect(await invoices(gm)).toBe(0);
    expect(await advance(gm, firstDueSecond)).toBeGreaterThanOrEqual(due);
    await expect.poll(() => invoices(gm)).toBe(1);
    await expect.poll(async () => (await timer(gm)).due).toBeGreaterThan(due);
  });
});

test.describe("Witcher", () => {
  test.skip(!process.env.E2E_FOUNDRY_WITCHER, "Set the Witcher system fixture path.");
  test.use({ systemId: "TheWitcherTRPG" });
  test("without Calendaria only Send now can issue", async ({ world }, info) => {
    const { gm } = world;
    const seed = await seedActor(gm);
    const form = await booking(gm, seed, "Market fee");
    const panel = form.locator("xpath=ancestor::*[@data-transaction][1]");

    await expect(panel.getByRole("radio", { name: "Schedule once" })).toBeDisabled();
    await expect(panel.getByRole("radio", { name: "Recurring", exact: true })).toBeDisabled();
    await expect(panel.locator("[data-unavailable]")).toBeVisible();
    await panel
      .locator(".invoices-transaction__settings")
      .screenshot({ path: info.outputPath("no-provider.png") });
    await sendOneOff(form);
    await expect.poll(() => invoices(gm)).toBe(1);
  });
});

test.describe("Witcher with Calendaria", () => {
  test.skip(
    !process.env.E2E_FOUNDRY_WITCHER ||
      !process.env.E2E_FOUNDRY_CALENDARIA ||
      !process.env.E2E_FOUNDRY_ATLAS,
    "Set the Witcher, Calendaria and Atlas fixture paths.",
  );
  test.use({ systemId: "TheWitcherTRPG", withCalendaria: true });
  test("scheduled delivery follows the selected world calendar", async ({ world }, info) => {
    const { gm } = world;

    await gm.waitForFunction(() => globalThis.CALENDARIA?.api.getActiveCalendar());
    await gm.evaluate(() => globalThis.CALENDARIA.api.setActiveCalendar("gregorian"));
    await verifyOnce(gm, info);
  });
});
test("the GM can recover a reviewed custom schedule if the calendar disappears", async ({
  world,
}, info) => {
  const { gm } = world;

  await seedActor(gm);

  const app = await openComposePane(gm);

  await app.locator("[name=title]").fill("Booking");
  await app.locator("[data-recipient-pair]").first().check();
  await app.locator("[data-catalog-prices] [data-currency-label=gp]").fill("2");
  await app.getByRole("radio", { name: "Schedule once" }).check();
  await captureTimingLayouts(app, info);
  await app.getByRole("button", { name: "Review transaction" }).click();

  const review = gm.locator(".invoices-review-page:visible");

  await gm.evaluate(() => game.settings.set("adventurers-ledger", "gameTimeProvider", "disabled"));
  await review.getByRole("button", { name: "Schedule delivery" }).click();
  await expect(review).toBeVisible();
  expect(await invoices(gm)).toBe(0);
  expect(await timer(gm)).toBeUndefined();
  await review.getByRole("button", { name: "Back to edit" }).click();
  await app.getByRole("radio", { name: "Send now" }).check();
  await captureSchedule(app, 680, "no-clock", info);
  await app.getByRole("button", { name: "Review transaction" }).click();
  await review.getByRole("button", { name: "Send to 1 recipient" }).click();
  await expect.poll(() => invoices(gm)).toBe(1);
});

async function verifyCourier(gm) {
  const quotes = await gm.evaluate(async () =>
    (await game.modules.get("adventurers-ledger").api.listInvoices()).map(({ snapshot }) => [
      snapshot.catalog.service.name,
      snapshot.lines[0].amount,
    ]),
  );

  expect(quotes).toEqual([
    ["Courier", 2],
    ["Courier", 2],
  ]);
}

async function captureTimingLayouts(app, info) {
  await app.page().setViewportSize({ width: 1600, height: 2800 });
  await app.evaluate((panel) => {
    const window = panel.closest(".application");

    foundry.applications.instances.get(window.id).setPosition({ height: 2700 });
  });
  await captureSchedule(app, 1360, "once", info);
  await captureSchedule(app, 326, "once-narrow", info);
  await app.getByRole("radio", { name: "Recurring", exact: true }).check();
  await app.locator("[data-installments]").fill("30");
  await expect(app.locator("[data-final-invoice]")).toBeVisible();
  await captureSchedule(app, 1360, "recurring", info);
  await captureSchedule(app, 326, "narrow", info);
}
