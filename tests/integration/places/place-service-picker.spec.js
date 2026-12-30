import { openCatalogSection } from "../helpers/catalog.js";
import { openManager } from "../helpers/manager.js";
import { catalogRecord } from "../helpers/service-list.js";
import { expect, test } from "../helpers/world.js";

test("Place service search scrolls after five rows and shows linked services as disabled", async ({
  world,
}, info) => {
  const gm = world.gm;
  await seedServices(gm);
  const ledger = await openCatalogSection(await openManager(gm), "Places");
  await ledger.getByRole("button", { name: "New Place" }).click();
  const target = ledger.locator("[data-place-service-drop]");
  await target.click();
  const picker = ledger.getByRole("dialog", { name: "Search services" });
  await expectFiveRows(picker);
  const eighth = picker.getByRole("button", { name: "Service 8", exact: true });
  await picker.getByRole("searchbox").fill("Service 8");
  await expect(eighth.locator("img")).toHaveAttribute("src", "icons/svg/coins.svg");
  await eighth.click();
  await target.click();
  await picker.getByRole("searchbox").fill("Service 8");
  await expect(eighth).toBeVisible();
  await expect(eighth).toBeDisabled();
  await picker.getByRole("searchbox").fill("");
  await eighth.scrollIntoViewIfNeeded();
  await picker.screenshot({ path: info.outputPath("service-picker.png") });
  await picker.getByRole("searchbox").press("Escape");
  await ledger.locator("[data-place-link-delete]").click();
  await target.click();
  await expect(eighth).toBeEnabled();
});

async function seedServices(gm) {
  for (let index = 1; index <= 8; index++)
    await catalogRecord(gm, {
      kind: "service",
      name: "Service " + index,
      image: index === 8 ? "icons/svg/coins.svg" : "",
      terms: {},
    });
}

async function expectFiveRows(picker) {
  const results = picker.locator(".invoices-category-browser__results");
  const rows = results.locator("[data-place-link-service]");
  await expect(rows).toHaveCount(8);
  const height = await results.evaluate((list) => list.clientHeight);
  const fifth = await rows.nth(4).boundingBox();
  const first = await rows.first().boundingBox();
  expect(height - (fifth.y + fifth.height - first.y)).toBeCloseTo(8, 0);
}
