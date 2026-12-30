import { paneBack } from "../helpers/pane-back.js";
import { openCatalogSection } from "../helpers/catalog.js";
import { openCurrencies, openManager } from "../helpers/manager.js";
import { catalogRecord } from "../helpers/service-list.js";
import { expect, test } from "../helpers/world.js";

async function captureHeader(pane, width, name, info) {
  await pane.evaluate((element, pixels) => {
    element.style.inlineSize = `${pixels}px`;
    element.style.maxInlineSize = "none";
  }, width);
  const compact = ["Services", "Places", "History"].includes(name);
  const header = pane.locator(
    compact
      ? "[data-grid-row]:visible"
      : ".invoices-page-header:visible, .invoices-detail-header:visible, .invoices-record-edit-header:visible",
  );
  const title = compact ? header.locator("[data-grid-title]") : header.getByRole("heading");
  if (compact) {
    await expect(title).toHaveText(name);
    await expect(header.locator("[data-grid-lock]")).toBeVisible();
    await expect(header.locator("[data-grid-toggle]")).toBeVisible();
  }
  await expect(title).toHaveCSS("font-size", compact ? "18px" : "32px");
  await expect(title).toHaveCSS("font-weight", compact ? "400" : "700");
  await expect(title).toHaveCSS("color", "rgb(241, 244, 247)");
  expect(await header.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
  await info.attach(name, { body: await pane.screenshot(), contentType: "image/png" });
}

test("History-style titles and creation controls stay shared across Ledger panes", async ({
  world: { gm },
}, info) => {
  const place = await catalogRecord(gm, { kind: "place", name: "Courier Guild Hall" });
  const longName = "Couriers’ Guild Hall and Exchange for the Northern Caravan Routes";
  const longPlace = await catalogRecord(gm, { kind: "place", name: longName });
  const ledger = await openManager(gm);
  await checkLists(ledger, info);
  const places = ledger.locator("[data-manager-panel=places]");
  const source = places.locator(`[data-catalog-detail="${place}"]`).first();
  await source.click();
  await captureHeader(places, 594, "Place detail", info);
  await expect(places.getByRole("heading", { name: "Places", exact: true })).toHaveCount(0);
  await expect(places.locator('.invoices-card-breadcrumb [aria-current="page"]')).toHaveText(
    "Courier Guild Hall",
  );
  await (await paneBack(places)).press("Enter");
  await expect(source).toBeFocused();
  await places.locator(`[data-catalog-detail="${longPlace}"]`).first().click();
  await captureHeader(places, 320, "Narrow place detail", info);
  await expect(places.locator(".invoices-detail-header__title")).toHaveText(longName);
  await checkCurrencies(gm, info);
});

async function checkCurrencies(gm, info) {
  const currencies = await openCurrencies(gm);
  await expect(currencies.getByRole("button", { name: "New Currency" })).toBeVisible();
  await captureHeader(currencies, 484, "Transaction currencies", info);
}

async function checkLists(ledger, info) {
  for (const [name, panel, width, action] of [
    ["Compose", "compose", 594],
    ["Services", "catalog", 460, "New Service"],
    ["Categories", "categories", 564, "New Category"],
    ["Statistics", "statistics", 828],
    ["History", "history", 836],
    ["Places", "places", 460, "New Place"],
  ]) {
    await openCatalogSection(ledger, name);
    const pane = ledger.locator(`[data-manager-panel="${panel}"]`);
    if (action)
      await expect(pane.getByRole("button", { name: action, exact: true })).toHaveCSS(
        "background-color",
        "rgb(232, 199, 128)",
      );
    await captureHeader(pane, width, name, info);
  }
}
