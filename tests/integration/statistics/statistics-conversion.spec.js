import { checkPinnedActions } from "../helpers/sticky-actions.js";
import { openCurrencies } from "../helpers/manager.js";
import { seedActor } from "../helpers/invoice.js";
import {
  openStatisticsPlayer,
  recordsFor,
  seedStatistics,
  captureStatistics,
} from "../helpers/statistics.js";
import { expect, test } from "../helpers/world.js";

import { viewStatistics, chooseDisplay } from "../helpers/conversion.js";

async function editRates(gm, info) {
  const pane = await openCurrencies(gm);
  const open = pane.getByRole("button", { name: "Conversions", exact: true });

  await open.click();

  const form = pane.locator(".invoices-reporting-currency-settings");

  await pane.evaluate((el) => {
    el.style.width = "484px";
    el.style.maxWidth = "none";
  });

  const rate = form.getByRole("textbox", { name: /Platinum/i });

  await rate.fill("0");
  await expect(form.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
  await expect(
    form.getByText("Enter a rate greater than zero.").filter({ visible: true }),
  ).toBeVisible();
  await captureStatistics(form, info.outputPath("rate-invalid-484.png"));
  await checkPinnedActions(pane, "Save", 484, info, "invalid-scrolled");
  await rate.fill("1/3");
  await expect(form.getByRole("button", { name: "Save", exact: true })).toBeEnabled();
  await form.getByRole("button", { name: "Cancel" }).click();
  await gm.getByRole("button", { name: "Discard changes" }).click();
  await open.click();
  await expect(rate).toHaveValue("10");
  await form.getByLabel("Statistics totals").selectOption({ label: "Convert to Platinum" });
  await captureStatistics(form, info.outputPath("rate-draft-484.png"));
  await form.getByRole("button", { name: "Save", exact: true }).click();
  await expect(open).toBeFocused();
}

function gmFixture(seed) {
  const records = [...recordsFor(seed, 0), ...recordsFor(seed, 1)];

  for (const record of records) {
    record.snapshot.lines.forEach((line) => {
      line.amount *= 4;
    });
    record.payments.forEach((payment) => {
      payment.amounts = payment.amounts.map((n) => 4 * n);
    });
  }

  return records;
}

function configureBoardCurrencies() {
  const definitions = ["gp", "pp"].map((unit) => ({
    kind: "actor",
    path: "system.currency." + unit,
    label: unit,
  }));

  return game.settings.set("adventurers-ledger", "paymentCurrencies", { definitions });
}

async function restoreDefault(gm, personal) {
  const pane = await openCurrencies(gm);
  const restore = pane.getByRole("button", { name: "Restore system defaults", exact: true });

  await restore.click();
  await expect(pane.getByText(/immediately resets currency definitions/)).toBeVisible();
  await restore.click();
  await expect(personal.locator(".invoices-tender-totals")).toContainText("96 Gold");
}

async function checkDisplayMenu(view) {
  for (const [label, path] of [
    ["World default · Gold", "systems/dnd5e/icons/currency/gold.webp"],
    ["Separate currencies", "icons/commodities/currency/coins-plain-stack-gold.webp"],
    ["Convert to Gold", "systems/dnd5e/icons/currency/gold.webp"],
    ["Convert to Platinum", "systems/dnd5e/icons/currency/platinum.webp"],
  ]) {
    const image = view.getByRole("button", { name: label, exact: true }).locator("img");

    await expect(image).toHaveAttribute("src", path);
    await expect(image).toHaveAttribute("alt", "");
  }
}

async function verifyGmDisplay(gm, info) {
  const view = await viewStatistics(gm, 828);

  await expect(view.locator(".invoices-tender-totals")).toContainText("168 Gold");
  await view.locator("[data-display-toggle]").click();
  await checkDisplayMenu(view);
  await captureStatistics(view, info.outputPath("menu-828.png"));
  await view
    .getByRole("button", { name: "Convert to Platinum", exact: true })
    .locator("img")
    .click();
  await expect(view.locator("[data-display-toggle]")).toBeFocused();
  await expect(view.locator(".invoices-tender-totals")).toContainText("≈17 Platinum");
  await expect(view.locator(".invoices-tender-totals")).toContainText("32 Courier Seals");
  await captureStatistics(view, info.outputPath("platinum-828.png"));
}

test("10.7f saves reporting rates and isolates personal display overrides", async ({
  world,
}, info) => {
  const { gm, open } = world;
  const seed = await seedActor(gm, { shared: true });
  const player = await openStatisticsPlayer(gm, open);

  await gm.evaluate(configureBoardCurrencies);
  await gm.evaluate(seedStatistics, gmFixture(seed));
  await verifyGmDisplay(gm, info);

  const personal = await viewStatistics(player, 412);

  await expect(personal.locator(".invoices-tender-totals")).toContainText("96 Gold");
  await chooseDisplay(personal, "Separate currencies");
  await editRates(gm, info);
  await expect(personal.locator(".invoices-tender-totals")).toContainText("96 Gold");
  await chooseDisplay(personal, "World default · Platinum");
  await expect(personal.locator(".invoices-tender-totals")).toContainText("≈10 Platinum");
  await expect(personal.locator("[data-display-toggle] img")).toHaveAttribute(
    "src",
    /platinum\.webp$/,
  );
  await captureStatistics(personal, info.outputPath("world-412.png"));
  await restoreDefault(gm, personal);
});
