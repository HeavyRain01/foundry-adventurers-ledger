import { sizeComposePane } from "../helpers/compose-pane.js";
import { compose, seedActor, sendOneOff } from "../helpers/invoice.js";
import { openManager } from "../helpers/manager.js";
import { catalogRecord } from "../helpers/service-list.js";
import { expect, test } from "../helpers/world.js";

async function captureEmpty(pane, info) {
  await pane.evaluate((el) => {
    el.style.inlineSize = "828px";
    el.style.maxInlineSize = "none";
    el.style.boxSizing = "border-box";
  });
  await pane.screenshot({ path: info.outputPath("empty.png") });
}

async function removeLastCategory(gm, pane, categoryId, info) {
  const ids = [];
  for (const name of ["Ferry", "Coach"])
    ids.push(await catalogRecord(gm, { kind: "service", name, categoryId, terms: {} }));
  await pane.getByRole("button", { name: "Delete Transport" }).click();
  const modal = gm.getByRole("dialog", { name: "Delete Transport?" });
  await expect(modal.getByRole("combobox")).toHaveCount(0);
  await expect(modal.getByText("Transport will be removed from 2 services.")).toBeVisible();
  await expect(modal.getByText("New Custom quotes will be uncategorized.")).toBeVisible();
  await modal.screenshot({ path: info.outputPath("last.png") });
  await modal.getByRole("button", { name: "Delete Category" }).click();
  await expect(modal).toHaveCount(0);
  const links = await gm.evaluate(
    (records) =>
      records.map(
        (id) => game.journal.get(id).getFlag("adventurers-ledger", "catalogEntry").categoryId,
      ),
    ids,
  );
  expect(links).toEqual(["", ""]);
}

test("empty categories, first default and deleting the last category", async ({ world }, info) => {
  const gm = world.gm;
  const manager = await openManager(gm);
  await manager.getByRole("button", { name: "Categories", exact: true }).first().click();
  const pane = manager.locator("[data-manager-panel=categories]");
  const empty = pane.getByText("No categories yet");
  await expect(empty).toBeVisible();
  await captureEmpty(pane, info);

  const saved = () =>
    gm.evaluate(() => game.settings.get("adventurers-ledger", "defaultCategoryId"));
  for (const name of ["Transport", "Meals"]) {
    await pane.getByRole("button", { name: "New Category" }).click();
    await pane.getByRole("textbox", { name: "Name", exact: true }).fill(name);
    await pane.getByRole("button", { name: "Create Category" }).click();
    await expect.poll(saved).toBeTruthy();
    await expect(pane.getByText("Default", { exact: true })).toBeVisible();
    if (name === "Meals") break;
    await removeLastCategory(gm, pane, await saved(), info);
    await expect(empty).toBeVisible();
    await expect.poll(saved).toBe("");
  }
});

test("a fresh world can review and issue a Custom quote without a category", async ({
  world,
}, info) => {
  const gm = world.gm;
  const seed = await seedActor(gm);
  const form = await compose(gm, { ...seed, description: "Caravan permits", amount: 3 });
  await sizeComposePane(form, 326);
  await expect(form.locator("[data-category-picker]")).toHaveCount(0);
  await form
    .locator("[data-description-saved]")
    .evaluate((el) => el.scrollIntoView({ block: "center" }));
  await gm
    .locator('[data-manager-panel="compose"]')
    .screenshot({ path: info.outputPath("quote-empty.png") });
  await sendOneOff(form);
  const snapshots = await gm.evaluate(async () => {
    const invoices = await game.modules.get("adventurers-ledger").api.listInvoices();
    return invoices.map((invoice) => invoice.snapshot);
  });
  expect(snapshots).toHaveLength(1);
  expect(snapshots[0]).not.toHaveProperty("category");
});
