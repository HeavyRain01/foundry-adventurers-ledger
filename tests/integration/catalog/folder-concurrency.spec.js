import { seedCatalogFolders } from "../helpers/catalog-folders.js";
import { openCatalog, openCatalogSection } from "../helpers/catalog.js";
import { expect, test } from "../helpers/world.js";

async function editors(world) {
  const ids = await seedCatalogFolders(world.gm);
  await world.gm.evaluate(async () => {
    await foundry.documents.User.create({ name: "Relief GM", role: CONST.USER_ROLES.GAMEMASTER });
  });
  const relief = await world.open("Relief GM");
  return { ids, first: await openCatalog(world.gm), second: await openCatalog(relief) };
}

function card(manager, id) {
  return manager.locator(`[data-folder-card="${id}"]`);
}

async function draft(manager, name, id) {
  if (id) await card(manager, id).locator("[data-folder-edit]").click();
  else await manager.locator("[data-folder-create]:visible").click();
  const page = manager.page();
  await page.locator(".invoices-folder-settings [name=name]").fill(name);
  return page.getByRole("button", { name: id ? "Save changes" : "Create folder", exact: true });
}

function stale(manager) {
  return manager.page().getByText("The folder or record changed. Try again.");
}

async function savedServices(gm) {
  return gm.evaluate(async () => {
    const journal = foundry.documents.JournalEntry;
    const [saved] = await journal.database.get(
      journal,
      { query: { _id: "advLedgrFoldersS" } },
      game.user,
    );
    const tree = saved.getFlag("adventurers-ledger", "virtualFolders");
    return tree.folders.map((folder) => folder.name).sort();
  });
}

test("Two GMs create folders together and edit independent branches", async ({ world }) => {
  const { first, second, ids } = await editors(world);
  const createA = await draft(first, "Market");
  const createB = await draft(second, "Harbor");
  await Promise.all([createA.click(), createB.click()]);
  for (const manager of [first, second]) {
    await expect(manager.locator("[data-folder-card]")).toHaveCount(4);
    await expect(manager.getByText("Market", { exact: true })).toBeVisible();
    await expect(manager.getByText("Harbor", { exact: true })).toBeVisible();
  }
  const renameA = await draft(first, "North", ids.red);
  const renameB = await draft(second, "South", ids.other);
  await Promise.all([renameA.click(), renameB.click()]);
  for (const manager of [first, second]) {
    await expect(card(manager, ids.red)).toContainText("North");
    await expect(card(manager, ids.other)).toContainText("South");
  }
  expect(await savedServices(world.gm)).toEqual(["Harbor", "Market", "North", "South", "Tretogor"]);
  await checkConflictingNames(first, second, ids);
});

async function checkConflictingNames(first, second, ids) {
  await Promise.all([openCatalogSection(first, "Places"), openCatalogSection(second, "Places")]);
  const east = await draft(first, "East", ids.region);
  const west = await draft(second, "West", ids.region);
  await Promise.all([east.click(), west.click()]);
  await expect
    .poll(async () => (await stale(first).count()) + (await stale(second).count()))
    .toBe(1);
  const winner = (await stale(first).count()) ? "West" : "East";
  for (const manager of [first, second])
    await expect(card(manager, ids.region)).toContainText(winner);
}

test("A stale rename and deleted destination leave the saved tree intact", async ({ world }) => {
  const { first, second, ids } = await editors(world);
  const old = await draft(second, "Outdated", ids.red);
  await (await draft(first, "Northern", ids.red)).click();
  await expect(card(second, ids.red)).toContainText("Northern");
  await old.click();
  await expect(stale(second)).toBeVisible();
  const dialog = second.page().locator(".invoices-draft-dialog").filter({ hasText: "Outdated" });
  await dialog.getByRole("button", { name: "Discard changes" }).click();
  await expect(old).toBeHidden();
  await stale(second).click();
  await expect(stale(second)).toBeHidden();
  await expect(card(second, ids.red)).toContainText("Northern");
  const grip = second.locator(`[data-folder-grip="${ids.city}"]`);
  await card(second, ids.red).locator("[data-folder-open]").click();
  await grip.click();
  const target = second.page().locator(`[data-move-to="${ids.other}"]`);
  await expect(target).toBeVisible();
  await card(first, ids.other).locator("[data-folder-delete]").click();
  await first.page().getByRole("button", { name: "Delete folder", exact: true }).click();
  await expect(card(first, ids.other)).toHaveCount(0);
  await target.click();
  await expect(stale(second)).toBeVisible();
  await expect(grip).toBeVisible();
  await grip.click();
  await expect(target).toHaveCount(0);
  await second.page().locator(`[data-move-to="${ids.root}"]`).click();
  await expect(card(first, ids.city)).toBeVisible();
  await expect(card(first, ids.other)).toHaveCount(0);
});
