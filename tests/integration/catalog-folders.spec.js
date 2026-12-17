import { sizeComposePane } from "./helpers/compose-pane.js";
import { openCatalog, openCatalogSection } from "./helpers/catalog.js";
import { seedCatalogFolders } from "./helpers/catalog-folders.js";
import { expect, test } from "./helpers/world.js";

test("Catalog folders move virtual entries and subfolders", async ({ world }, info) => {
  const { gm } = world;
  const { root, red, city, other, serviceId } = await seedCatalogFolders(gm);
  const manager = await openCatalog(gm);
  await catalogWidth(manager, 828);
  const card = manager.locator('[data-folder-card="' + red + '"]');
  await expect(card).toContainText("1 subfolder");
  await card.locator("[data-folder-open]").click();
  await manager.locator('[data-folder-open="' + city + '"]').click();
  const grip = manager.locator('[data-catalog-drag="' + serviceId + '"]');
  await grip.dragTo(manager.locator('[data-folder-open="' + root + '"]'));
  await expect(grip).toHaveCount(0);
  await manager.locator('[data-folder-open="' + root + '"]').click();
  await manager.locator('[data-folder-grip="' + other + '"]').dragTo(card);
  await expect(card).toContainText("2 subfolders");
  await manager
    .locator(".invoices-services-list:visible")
    .screenshot({ path: info.outputPath("catalog.png") });
  await expect(grip).toBeVisible();
  await grip.press("Enter");
  await gm.locator('[data-move-to="' + city + '"]').click();
  await expect
    .poll(() => gm.evaluate((key) => game.journal.get(key).folder.id, serviceId))
    .toBe(city);
  await expect(grip).toBeHidden();
  await checkPlaces(manager, info);
});
async function checkPlaces(manager, info) {
  await openCatalogSection(manager, "Places");
  await expect(manager.locator("[data-folder-card]:visible")).toContainText("Pontar");
  await catalogWidth(manager, 412);
  await manager
    .locator(".invoices-places-list:visible")
    .screenshot({ path: info.outputPath("places-412.png") });
  await manager.locator("[data-folder-card]:visible [data-folder-open]").click();
  const grip = manager.locator("[data-place-card]:visible [data-catalog-drag]");
  await grip.dragTo(manager.locator(".invoices-places-list:visible [data-folder-up]"));
  await expect(grip).toHaveCount(0);
  await manager.locator(".invoices-places-list:visible [data-folder-open]").click();
  await grip.dragTo(manager.locator("[data-folder-card]:visible"));
  await expect(grip).toHaveCount(0);
  await expect(manager.locator("[data-folder-card]:visible")).toContainText("1 place");
}

test("Quote search selects deep matches and jumps to their folder", async ({ world }, info) => {
  const { gm } = world;
  const { serviceId, city } = await seedCatalogFolders(gm);
  await gm.evaluate(() => game.modules.get("adventurers-ledger").api.openComposer());
  const form = gm.locator('[data-manager-panel="compose"]');
  await form.getByRole("radio", { name: "Service quote", exact: true }).check();
  const trigger = form.locator("[data-quote-field=serviceId]");
  await sizeComposePane(form, 326);
  await trigger.click();
  const picker = form.locator("[data-quote-browser]");
  await picker.screenshot({ path: info.outputPath("service-root.png") });
  await picker.getByRole("searchbox").fill("Courier");
  const choice = picker.locator('[data-quote-result="' + serviceId + '"]');
  await expect(choice).toBeVisible();
  await picker.screenshot({ path: info.outputPath("root-326.png") });
  await picker.locator("[data-folder-jump]").click();
  await expect(choice).toBeVisible();
  await picker.screenshot({ path: info.outputPath("quote.png") });
  await checkAncestors(picker, choice);
  await removeOpenFolder(gm, picker, city);
  await expect(picker.locator("[data-quote-toggle]")).toHaveCount(0);
  await choice.click();
  await trigger.click();
  await expect(choice).toHaveCount(0);
  await picker.press("Escape");
  await checkLinkedPlace(form, picker);
});

async function checkLinkedPlace(form, picker) {
  await form.locator("[data-quote-field=attachmentId]").click();
  await expect(picker.locator(".invoices-catalog-folder")).toContainText("Pontar");
  await picker.getByRole("searchbox").fill("North");
  await expect(picker.locator("[data-folder-jump]")).toContainText("1 match");
  await expect(picker.locator("[data-quote-result]")).toHaveCount(2);
  await picker.locator("[data-quote-result]").last().click();
  await expect(form.locator("[data-quote-field=attachmentId]")).toContainText("North Gate");
}

async function catalogWidth(manager, width) {
  await manager.locator(".invoices-services-list:visible").evaluate((body, pixels) => {
    body.closest("[data-manager-content]").style.width = pixels + "px";
  }, width);
}

test("Folder settings respect cancel, save, sidebar independence and contents-preserving deletion", async ({
  world,
}, info) => {
  const { gm } = world;
  const { city, red, serviceId } = await seedCatalogFolders(gm);
  const manager = await openCatalog(gm);
  await catalogWidth(manager, 828);
  const card = manager.locator('[data-folder-card="' + red + '"]');
  await editFolder(gm, card, info);
  await card.locator("[data-folder-open]").click();
  await removeCity(gm, manager, city);
  await expect
    .poll(() => gm.evaluate((key) => game.journal.get(key)?.folder?.id, serviceId))
    .toBe(city);
  await gm.evaluate(
    (key) => game.journal.get(key).update({ folder: "advLedgrJournal2" }),
    serviceId,
  );
  await expect(manager.locator('[data-service-card="' + serviceId + '"]')).toBeVisible();
});
async function removeCity(gm, manager, city) {
  await manager.locator('[data-folder-delete="' + city + '"]').click();
  await gm.getByRole("button", { name: "Delete folder", exact: true }).click();
  await expect(manager.locator('[data-folder-card="' + city + '"]')).toHaveCount(0);
}

async function editFolder(gm, card, info) {
  await card.locator("[data-folder-edit]").click();
  const settings = gm.locator(".invoices-folder-settings");
  await settings.locator("[name=name]").fill("Cancel me");
  await settings.locator("xpath=ancestor::form").getByText("Cancel", { exact: true }).click();
  await gm.getByRole("button", { name: "Discard changes" }).click();
  await expect(settings).toBeHidden();
  await expect(card).toContainText("Redania");
  await card.locator("[data-folder-edit]").click();
  await settings.locator("[name=name]").fill("Temeria");
  await settings.locator("[name=color]").fill("#aa99ee");
  await settings.screenshot({ path: info.outputPath("settings.png") });
  await gm.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(card).toContainText("Temeria");
  await expect(card).toHaveAttribute("style", /aa99ee/i);
}

async function removeOpenFolder(gm, picker, city) {
  await gm.evaluate(
    (key) => game.folders.get(key).delete({ deleteContents: false, deleteSubfolders: false }),
    city,
  );
  await expect(picker.locator("[data-quote-path]")).toHaveText("Services");
  await expect(picker.getByRole("searchbox")).toHaveValue("Courier");
  await expect(picker.locator("[data-folder-jump]")).toContainText("Redania");
}

async function checkAncestors(picker, choice) {
  const up = picker.getByRole("button", { name: "Go up", exact: true });
  await up.press("Enter");
  await expect(picker.locator("[data-folder-jump]").locator("small")).toHaveText("1 match");
  await expect(picker.getByRole("searchbox")).toHaveValue("Courier");
  await picker.locator("[data-quote-path] button").first().click();
  await expect(up).toBeHidden();
  await expect(picker.getByRole("searchbox")).toHaveValue("Courier");
  await expect(picker.locator("[data-folder-jump]").locator("small")).toHaveText("1 match");
  await picker.locator("[data-folder-jump]").click();
  await expect(choice).toBeVisible();
}

test("Catalog folders allow deep nesting, keep filters and survive reload", async ({
  world,
}, info) => {
  const { gm } = world;
  const { red, other, serviceId } = await seedCatalogFolders(gm);
  const manager = await openCatalog(gm);
  await catalogWidth(manager, 828);
  const country = manager.locator('[data-folder-card="' + red + '"]');
  const empty = manager.locator('[data-folder-card="' + other + '"]');
  await country.locator("[data-folder-grip]").dragTo(empty);
  await expect(country).toHaveCount(0);
  await empty.locator("[data-folder-open]").click();
  const search = manager.locator(".invoices-services-list:visible [name=query]");
  await search.fill("Courier");
  const jump = manager.locator("[data-folder-jump]:visible");
  await expect(jump.locator("small")).toHaveText("1 match");
  await jump.click();
  await expect(search).toHaveValue("Courier");
  await expect(manager.locator(".invoices-folder-results:visible")).toContainText("Here");
  await expect(manager.locator('[data-service-card="' + serviceId + '"]')).toBeVisible();
  await manager
    .locator(".invoices-services-list:visible")
    .screenshot({ path: info.outputPath("nested.png") });
  await expect(search).toHaveValue("Courier");
  await gm.reload();
  await gm.waitForFunction(() => game.ready);
  await openCatalog(gm);
  await expect(empty).toContainText("1 subfolder");
});
