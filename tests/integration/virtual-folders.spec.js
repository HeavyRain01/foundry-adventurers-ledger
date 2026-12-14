import { openManager } from "./helpers/manager.js";
import { seedCatalogFolders } from "./helpers/catalog-folders.js";
import { openCatalog, openCatalogSection } from "./helpers/catalog.js";
import { expect, test } from "./helpers/world.js";

async function createFolder(gm, manager, name) {
  await manager.locator("[data-folder-create]:visible").click();
  const field = gm.locator(".invoices-folder-settings [name=name]");
  await field.fill(name);
  await gm.getByRole("button", { name: "Create folder", exact: true }).click();
  const card = manager.locator("[data-folder-card]:visible").filter({ hasText: name });
  await expect(card).toBeVisible();
  await card.locator("[data-folder-open]").click();
}

test("GM builds a four-level Places tree and saves a Place inside it", async ({ world }, info) => {
  const { gm } = world;
  const manager = await openCatalog(gm);
  await openCatalogSection(manager, "Places");
  const pane = manager.locator(".invoices-places-list:visible");
  await pane.evaluate((body) => {
    body.closest("[data-manager-content]").style.width = "412px";
  });
  for (const name of ["Redania", "Pontar", "Oxenfurt", "Market"])
    await createFolder(gm, manager, name);
  await expect(pane.locator(".invoices-folder-path")).toContainText("Market");
  await manager.getByRole("button", { name: "New Place", exact: true }).click();
  const form = manager.getByRole("form", { name: "New Place" });
  await form.getByLabel("Name", { exact: true }).fill("Town Hall");
  await form.locator("button[type=submit]").last().click();
  await expect(pane.locator("[data-place-card]")).toContainText("Town Hall");
  await pane.screenshot({ path: info.outputPath("market.png") });
  await pane.locator(".invoices-folder-path button").first().click();
  await expect(pane.locator("[data-folder-card]")).toContainText("1 place");
  await pane.screenshot({ path: info.outputPath("places.png") });
  await expect(pane.getByText("Folder", { exact: true })).toHaveCount(0);
});

async function openReliefQuote(gm, open) {
  await gm.evaluate(async () => {
    await foundry.documents.User.create({ name: "Relief GM", role: CONST.USER_ROLES.GAMEMASTER });
  });
  const relief = await open("Relief GM");
  await relief.evaluate(() => game.modules.get("adventurers-ledger").api.openComposer());
  const form = relief.locator('[data-manager-panel="compose"]');
  await form.getByRole("radio", { name: "Service quote", exact: true }).check();
  await form.locator("[data-quote-field=serviceId]").click();
  const picker = form.locator("[data-quote-browser]");
  return picker;
}

test("A second GM sees virtual moves live in a quote while players lack folder permissions", async ({
  world,
}, info) => {
  const { gm, open } = world;
  const { red, other, serviceId } = await seedCatalogFolders(gm);
  const picker = await openReliefQuote(gm, open);
  const folder = picker.locator(".invoices-catalog-folder");
  await expect(folder).toContainText("Redania");
  const manager = await openCatalog(gm);
  await manager.locator("[data-folder-toggle]:visible").click();
  await manager
    .locator('[data-folder-grip="' + red + '"]')
    .dragTo(manager.locator('[data-folder-card="' + other + '"]'));
  await expect(folder).toContainText("Seasonal");
  await picker.screenshot({ path: info.outputPath("quote-live.png") });
  for (const name of ["Seasonal", "Redania", "Tretogor"]) {
    await expect(folder).toContainText(name);
    await folder.click();
  }
  await expect(picker.locator('[data-quote-result="' + serviceId + '"]')).toBeVisible();
  await checkPlayer(await open("Payer"));
});

async function checkPlayer(payer) {
  const access = await payer.evaluate(() => {
    const journal = game.journal.get("advLedgrFoldersS");
    return [
      !!journal?.testUserPermission(game.user, "LIMITED"),
      !!journal?.canUserModify(game.user, "update"),
    ];
  });
  expect(access).toEqual([false, false]);
  const manager = await openManager(payer);
  await expect(
    manager.locator("[data-folder-create], [data-folder-card], [data-folder-toggle]"),
  ).toHaveCount(0);
}

test("Go up moves a service or folder one level and returns focus on navigation", async ({
  world,
}, info) => {
  const { gm } = world;
  const { serviceId, red, city } = await seedCatalogFolders(gm);
  const manager = await openCatalog(gm);
  const pane = manager.locator(".invoices-services-list:visible");
  await pane.evaluate((body) => {
    body.closest("[data-manager-content]").style.width = "828px";
  });
  const up = pane.getByRole("button", { name: "Go up", exact: true });
  await pane.locator("[data-folder-toggle]").click();
  await expect(up).toBeHidden();
  await pane.locator('[data-folder-open="' + red + '"]').click();
  const child = pane.locator('[data-folder-open="' + city + '"]');
  await child.click();
  await checkPath(pane, info);
  const grip = pane.locator('[data-catalog-drag="' + serviceId + '"]');
  await grip.dragTo(up);
  await expect(grip).toHaveCount(0);
  await expect(pane.locator("[aria-current=page]:visible")).toHaveText("Tretogor");
  await up.press("Space");
  await expect(child).toBeFocused();
  await expect(grip).toBeVisible();
  await pane.locator("[data-folder-grip]").dragTo(up);
  await expect(child).toHaveCount(0);
  await up.click();
  await expect(up).toBeHidden();
  await expect(child).toBeVisible();
});
async function checkPath(pane, info) {
  const path = pane.locator("nav.invoices-folder-path");
  await expect(path.locator("button")).toHaveText(["Services", "Redania"]);
  await expect(path.locator("button").first()).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await pane.screenshot({ path: info.outputPath("go-up.png") });
}
