import { selectPlaceService } from "../helpers/place-switch.js";
import {
  addNamedEntry,
  addServiceCurrency,
  saveEntry,
  serviceDescription,
} from "../helpers/catalog.js";
import { seedActor } from "../helpers/invoice.js";
import { leaveCompose, captureManagerUI, openManager } from "../helpers/manager.js";
import { expect, test } from "../helpers/world.js";

async function verifySearch(places) {
  const search = places.getByRole("searchbox", { name: "Search places" });
  await search.fill("harbor");
  await expect(places.getByRole("status")).toHaveText("1 place");
  await expect(places.locator("[data-place-card]:visible")).toHaveCount(1);
  await search.fill("blacksmith");
  await expect(places.getByText("No matching places")).toBeVisible();
  await places.getByRole("button", { name: "Clear search" }).click();
  await expect(search).toBeFocused();
  await expect(places.getByRole("status")).toHaveText("2 places");
}

async function editAndLink(places) {
  const cards = places.locator("[data-place-card]");
  await cards
    .filter({ hasText: "East Gate" })
    .getByRole("button", { name: "Edit", exact: true })
    .click();
  const editor = places.getByRole("form", { name: "Edit Place" });
  await editor.getByLabel("Name", { exact: true }).fill("East Ferry Gate");
  await selectPlaceService(editor, "Ferry crossing");
  await saveEntry(editor);
  return cards.filter({ hasText: "East Ferry Gate" });
}

async function verifyRemoval(card, gm) {
  const action = card.getByRole("button", { name: "Delete", exact: true });
  await action.click();
  const dialog = gm.getByRole("dialog", { name: "Delete place?" });
  await expect(dialog.getByText(/removes 1 place attachments/)).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(action).toBeFocused();
  await action.click();
  await dialog.getByRole("button", { name: "Delete place" }).click();
  await expect(card).toHaveCount(0);
}

async function setupPlaces(gm) {
  await seedActor(gm);
  const ledger = await openManager(gm);
  await ledger.getByRole("button", { name: "Services", exact: true }).click();
  for (const name of ["Ferry crossing", "Inn dinner"])
    await addNamedEntry(ledger, "Service", name, async (form) => {
      await serviceDescription(form).fill(name);
      await addServiceCurrency(form, "gp", "2");
    });
  await ledger.getByRole("button", { name: "Places", exact: true }).click();
  const places = ledger.locator("[data-manager-panel=places]");
  await expect(places.getByText("No places yet")).toBeVisible();
  await addNamedEntry(places, "Place", "West Dock", async (form) => {
    await serviceDescription(form).fill("A harbor on the river.");
  });
  await addNamedEntry(places, "Place", "East Gate");
  return places;
}

async function verifyResponsive(places, gm, info) {
  const grid = places.locator("[data-places-grid]");
  const countColumns = () =>
    grid.evaluate((element) => getComputedStyle(element).gridTemplateColumns.split(" ").length);
  await expect.poll(countColumns).toBe(3);
  await captureManagerUI(gm, info, "places-desktop");
  await gm.setViewportSize({ width: 540, height: 840 });
  await expect.poll(countColumns).toBe(1);
  await captureManagerUI(gm, info, "places-narrow");
}

test("INV-U06 Places search, edit, link, launch and delete from responsive cards", async ({
  world,
}, info) => {
  const { gm } = world;
  const places = await setupPlaces(gm);
  await verifySearch(places);
  const card = await editAndLink(places);
  await expect(card.getByText("1 linked service")).toBeVisible();
  await expect(card.getByText("Ferry crossing")).toHaveCount(0);
  await verifyResponsive(places, gm, info);
  const header = card.locator("footer .invoices-card-actions");
  const start = header.getByRole("button", { name: "Start transaction" });
  await expect(start.locator(".fa-right-left")).toHaveCount(1);
  await expect(header.getByRole("button")).toHaveCount(3);
  await start.click();
  const composer = gm.locator('[data-manager-panel="compose"]');
  await expect(composer.locator("[data-quote-field=serviceId]")).toContainText("Ferry crossing");
  await leaveCompose(composer.page(), "places");
  await verifyRemoval(card, gm);
  await expect(places.getByRole("status")).toHaveText("1 place");
});
