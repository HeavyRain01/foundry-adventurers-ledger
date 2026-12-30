import {
  addNamedEntry,
  chooseServiceImage,
  dropFromDirectory,
  expectPrivateJournal,
  saveEntry,
  seedJournal,
  serviceDescription,
} from "../helpers/catalog.js";
import { matchPaneWidth } from "../helpers/place-detail.js";
import { expectAlignedActions } from "../helpers/evidence.js";
import { seedActor } from "../helpers/invoice.js";
import { captureManagerUI, openManager } from "../helpers/manager.js";
import { expect, test } from "../helpers/world.js";

const NAME = "Courier Guild Hall";
const IMAGE = "icons/environment/settlement/tavern.webp";
const DESCRIPTION = "The guild handles sealed deliveries.";

async function fillPlace(form, journalId) {
  await form.getByLabel("Name", { exact: true }).fill(NAME);
  const description = serviceDescription(form);
  await description.click();
  await description.press("ControlOrMeta+b");
  await form.page().keyboard.insertText(DESCRIPTION);
  await expect(description.locator("strong")).toHaveText(DESCRIPTION);
  await chooseServiceImage(form, IMAGE);
  const drop = form.locator("[data-service-journal-drop]");
  await expect(drop).toHaveAccessibleName("Drop a Journal entry here");

  const journal = drop.getByRole("button", { name: "Private inn notes" });
  await dropFromDirectory(drop, "journal", journalId);
  await expect(journal).toBeEnabled();
  await drop.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(drop).toBeFocused();
  await expect(drop.getByRole("combobox")).toHaveCount(0);
  await dropFromDirectory(drop, "journal", journalId);
  await expect(journal).toBeEnabled();
}

async function verifyNarrow(places, form, info) {
  await places.page().setViewportSize({ width: 540, height: 840 });
  await matchPaneWidth(places, places.page(), 452);
  const columns = form.locator(".invoices-service-columns");
  await expect
    .poll(() => columns.evaluate((grid) => getComputedStyle(grid).gridTemplateColumns.split(" ")))
    .toHaveLength(1);
  expect(await form.evaluate((element) => element.scrollWidth)).toBeLessThanOrEqual(
    await form.evaluate((element) => element.clientWidth),
  );
  const toolbar = form.locator("[data-invoice-description] menu");
  expect(await toolbar.evaluate((menu) => menu.scrollWidth)).toBeLessThanOrEqual(
    await toolbar.evaluate((menu) => menu.clientWidth),
  );
  const create = form.getByRole("button", { name: "Create place" });
  await create.scrollIntoViewIfNeeded();
  await expect(create).toBeInViewport();
  await expectAlignedActions(form.getByRole("button", { name: "Cancel" }), create);
  await captureManagerUI(places.page(), info, "narrow-place");
}

async function verifyNavigation(places, form) {
  const add = places.getByRole("button", { name: "New Place" });
  await add.click();
  const name = form.getByLabel("Name", { exact: true });
  await expect(name).toBeFocused();
  await form.getByRole("button", { name: "Create place" }).click();
  expect(await name.evaluate((input) => input.validity.valueMissing)).toBe(true);
  await name.fill("Abandoned place");
  await form.getByRole("button", { name: "Cancel" }).click();
  await form.page().getByRole("button", { name: "Discard changes" }).click();
  await expect(add).toBeFocused();
  await add.click();
  await expect(name).toHaveValue("");
  await form.getByRole("button", { name: "Places", exact: true }).click();
  await expect(add).toBeFocused();
  await expect(places.getByText("No places yet")).toBeVisible();
}

test("INV-U08 New Place saves optional media and formatted details in a responsive pane", async ({
  world,
}, info) => {
  const { gm } = world;
  const { payerId } = await seedActor(gm);
  const journalId = await seedJournal(gm);
  const ledger = await openManager(gm);
  await ledger.getByRole("button", { name: "Places", exact: true }).click();
  const places = ledger.locator("[data-manager-panel=places]");
  const form = places.getByRole("form", { name: "New Place" });
  await verifyNavigation(places, form);
  await addNamedEntry(places, "Place", "East Gate");
  await places.getByRole("button", { name: "New Place" }).click();
  await matchPaneWidth(places, gm, 800);
  await captureManagerUI(gm, info, "blank-place");
  await fillPlace(form, journalId);
  await captureManagerUI(gm, info, "filled-place");
  await verifyNarrow(places, form, info);
  await saveEntry(form);
  await expect(places.getByRole("status")).toHaveText("2 places");
  await places.getByRole("button", { name: /^Courier Guild Hall \(/ }).click();
  await expect(places.locator(".invoices-place-detail__artwork img")).toHaveAttribute("src", IMAGE);
  await expect(places.locator("[data-description-format] strong")).toHaveText(DESCRIPTION);
  await places.getByRole("button", { name: "Private inn notes" }).click();
  await expect
    .poll(() => gm.evaluate((id) => game.journal.get(id).sheet.rendered, journalId))
    .toBe(true);
  await expectPrivateJournal(gm, journalId, payerId);
});
