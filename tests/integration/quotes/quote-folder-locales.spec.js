import { readFileSync } from "node:fs";
import { seedCatalogFolders } from "../helpers/catalog-folders.js";
import { openComposePane, sizeComposePane } from "../helpers/compose-pane.js";
import { expect, test } from "../helpers/world.js";

async function checkRecovery(form, locale, width, info) {
  const dictionary = new URL("../../../lang/" + locale + ".json", import.meta.url);
  const wording = JSON.parse(readFileSync(dictionary, "utf8")).INVOICES.QuoteFolderRecovery;
  await sizeComposePane(form, width);
  const trigger = form.locator("[data-quote-field=serviceId]");
  await trigger.press("Enter");
  const picker = form.locator("[data-quote-browser]");
  await picker.locator(".invoices-catalog-folder").press("Enter");
  const search = picker.getByRole("searchbox");
  await search.fill("Missing");
  const recovery = picker.locator("[data-quote-recovery]");
  await expect(recovery).toBeVisible();
  await expect(recovery).toHaveText(wording);
  await picker.screenshot({ path: info.outputPath(locale + "-" + width + ".png") });
  expect(await picker.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await picker.locator("[data-quote-clear]").press("Enter");
  await expect(search).toBeFocused();
  await expect(search).toHaveValue("");
  await expect(picker.getByRole("status")).toBeHidden();
  await search.press("Escape");
  await expect(trigger).toBeFocused();
}

for (const locale of ["ru", "uk"]) {
  test("Service search recovery fits both picker widths in " + locale, async ({ world }, info) => {
    const { gm } = world;
    await seedCatalogFolders(gm);
    await gm.evaluate((language) => game.settings.set("core", "language", language), locale);
    await gm.reload({ waitUntil: "domcontentloaded" });
    await gm.waitForFunction(
      (lang) => game.ready && game.i18n.lang === lang && canvas.ready,
      locale,
    );
    const form = await openComposePane(gm);
    await form.locator("input[type=radio][value=service]").check();
    for (const width of [632, 326]) await checkRecovery(form, locale, width, info);
  });
}
