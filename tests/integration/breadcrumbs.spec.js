import { openManager } from "./helpers/manager.js";
import { catalogRecord } from "./helpers/service-list.js";
import { expect, test } from "./helpers/world.js";

async function pairedCatalog(gm) {
  const categoryId = await catalogRecord(gm, { kind: "category", name: "Baths" });
  const serviceId = await catalogRecord(gm, { kind: "service", name: "Hot Bath", categoryId });
  await catalogRecord(gm, { kind: "variant", name: "Private", serviceId });
  const ledger = await openManager(gm);
  const layouts = ledger.getByLabel("Layouts", { exact: true });
  await layouts.click();
  await ledger.getByRole("button", { name: "Two columns" }).click();
  await ledger.getByLabel("Pane 1 destination").locator('[value="categories"]').click();
  await ledger
    .locator('[data-manager-panel="categories"] [data-catalog-detail="' + categoryId + '"]')
    .click();
  return ledger;
}
test("linked records stay in their pane and each breadcrumb identifies its current page", async ({
  world: { gm },
}, info) => {
  const ledger = await pairedCatalog(gm);
  const right = ledger.locator('[data-pane-key="catalog"]');
  await right.getByRole("searchbox").fill("untouched");
  await ledger
    .locator('[data-manager-panel="categories"]')
    .getByRole("button", { name: "Hot Bath", exact: true })
    .click();
  const left = ledger.locator('[data-pane-key="catalog~2"]');
  const path = left.getByRole("navigation");
  await expect(path.locator('[aria-current="page"]')).toHaveText("Hot Bath");
  await left.getByRole("button", { name: "Private", exact: true }).click();
  await expect(path.getByRole("button")).toHaveText(["Services", "Hot Bath"]);
  await expect(path.locator('[aria-current="page"]')).toHaveText("Private");
  await captureNarrowPath(left, path, info);
  await path.getByRole("button", { name: "Hot Bath" }).press("Enter");
  await expect(path.locator('[aria-current="page"]')).toHaveText("Hot Bath");
  await path.getByRole("button", { name: "Services" }).click();
  await expect(path.locator('[aria-current="page"]')).toHaveText("Services");
  await expect(path.getByRole("button")).toHaveCount(0);
  await expect(right.getByRole("searchbox")).toHaveValue("untouched");
});

async function captureNarrowPath(pane, path, info) {
  await pane.evaluate((node) => {
    node.style.inlineSize = "412px";
    node.style.maxInlineSize = "100%";
  });
  for (const label of ["Services", "Hot Bath", "Private"])
    await expect(path.getByText(label, { exact: true })).toBeVisible();
  await pane.screenshot({ path: info.outputPath("variation-412.png") });
}
test("currency settings use the same path in a narrow pane", async ({ world: { gm } }, info) => {
  const ledger = await openManager(gm);
  await ledger.getByLabel("Pane 1 destination").locator('[value="currencies"]').click();
  const pane = ledger.locator('[data-pane-key="currencies"]');
  await pane.locator('[data-currency="reporting"]').click();
  const path = pane.getByRole("navigation");
  await expect(path.getByRole("button")).toHaveText("Transaction currencies");
  await expect(path.locator('[aria-current="page"]')).toHaveText("Statistics currencies");
  await pane.evaluate((node) => {
    node.style.inlineSize = "412px";
  });
  await pane.screenshot({ path: info.outputPath("statistics-currencies-412.png") });
  await path.getByRole("button").press("Enter");
  await expect(pane.locator('[data-currency="reporting"]')).toBeVisible();
});
