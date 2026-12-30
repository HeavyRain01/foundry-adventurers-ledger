import { matchPaneWidth } from "../helpers/place-detail.js";
import { openManager } from "../helpers/manager.js";
import { expect, test } from "../helpers/world.js";

async function openPair(page) {
  const ledger = await openManager(page);
  const menu = ledger.getByLabel("Layouts", { exact: true });
  await menu.click();
  await ledger.getByRole("button", { name: "Two columns" }).click();
  const first = ledger.getByRole("navigation", { name: "Pane 1 destination" });
  await expect(first.locator("[value=batches]")).toHaveCount(0);
  await expect(first.getByRole("button", { name: "Schedules", exact: true })).toBeVisible();
  const second = ledger.getByRole("navigation", { name: "Pane 2 destination" });
  await first.getByRole("button", { name: "Services", exact: true }).click();
  await second.getByRole("button", { name: "Places", exact: true }).click();
  return { ledger, first, second };
}

async function matchBoardWidth(page, ledger) {
  await ledger.getByRole("button", { name: "Exit full screen" }).click();
  await page.evaluate(() => {
    const app = foundry.applications.instances.get("adventurers-ledger-manager");
    const pane = app.element.querySelector("[data-pane-controls]");
    app.setPosition({
      left: 0,
      top: 0,
      width: app.element.offsetWidth + 2 * (500 - pane.offsetWidth),
    });
  });
  await expect
    .poll(() =>
      ledger
        .locator("[data-pane-controls]")
        .first()
        .evaluate((el) => el.offsetWidth),
    )
    .toBe(500);
}

async function verifyNarrow(ledger, second, info) {
  await second.getByRole("button", { name: "Places", exact: true }).click();
  await ledger.getByRole("button", { name: "Enter full screen" }).click();
  await ledger.page().setViewportSize({ width: 266, height: 700 });
  const header = ledger.locator("[data-pane-controls]:visible");
  await matchPaneWidth(header, ledger.page(), 240);
  const places = header.getByRole("button", { name: "Places", exact: true });
  const labels = ledger.getByRole("switch", { name: "Show labels" });
  for (const mode of ["icons", "labels"]) {
    await places.press("ArrowRight");
    await ledger.page().keyboard.press("ArrowLeft");
    await expect(places).toBeFocused();
    await expect(places).toHaveAttribute("aria-current", "true");
    await header.screenshot({
      path: info.outputPath("narrow-" + mode + ".png"),
      style: "#notifications { visibility: hidden; }",
    });
    await ledger.getByLabel("Layouts", { exact: true }).press("Enter");
    await labels.press("Space");
    await ledger.getByLabel("Layouts", { exact: true }).press("Enter");
  }
}

async function checkDisplayModes(ledger, services, places, labels, info) {
  const menu = ledger.getByLabel("Layouts", { exact: true });
  await expect(services.locator("span")).toBeHidden();
  await ledger.screenshot({ path: info.outputPath("pane-icons.png") });
  await menu.click();
  await expect(labels).not.toBeChecked();
  await labels.press("Space");
  await expect(labels).toBeChecked();
  await expect(labels).toBeFocused();
  await ledger.screenshot({ path: info.outputPath("layouts-labels.png") });
  await menu.click();
  await expect(places.locator("span")).toBeVisible();
  const icon = await services.locator("i").boundingBox();
  const label = await services.locator("span").boundingBox();
  expect(icon.y + icon.height).toBeLessThanOrEqual(label.y);
  expect(Math.abs(icon.x + icon.width / 2 - label.x - label.width / 2)).toBeLessThan(1);
  await ledger.screenshot({ path: info.outputPath("pane-labels.png") });
  await menu.click();
  await labels.click();
  await menu.click();
}

test("GM pane rows keep independent destinations across display modes", async ({ world }, info) => {
  const { gm } = world;
  const { ledger, first, second } = await openPair(gm);
  await matchBoardWidth(gm, ledger);
  const services = first.getByRole("button", { name: "Services", exact: true });
  const places = second.getByRole("button", { name: "Places", exact: true });
  const labels = ledger.getByRole("switch", { name: "Show labels" });
  await expect(services).toHaveAttribute("aria-current", "true");
  await expect(places).toHaveAttribute("aria-current", "true");
  await checkDisplayModes(ledger, services, places, labels, info);
  await places.press("End");
  const currencies = second.getByRole("button", { name: "Currencies" });
  await expect(currencies).toBeFocused();
  await expect(places).toHaveAttribute("aria-current", "true");
  await currencies.press("Enter");
  await expect(currencies).toHaveAttribute("aria-current", "true");
  await expect(services).toHaveAttribute("aria-current", "true");
  await verifyNarrow(ledger, second, info);
});
