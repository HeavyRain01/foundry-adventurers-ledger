import { readFileSync } from "node:fs";
import { seedActor } from "../helpers/invoice.js";
import { expect, test } from "../helpers/world.js";

const dictionary = new URL("../../../lang/uk.json", import.meta.url);
const wording = JSON.parse(readFileSync(dictionary, "utf8")).INVOICES;

test("Ukrainian default layout stays readable and reserved at both widths", async ({
  world,
}, info) => {
  const { gm } = world;
  await seedActor(gm);
  await gm.evaluate(() => game.settings.set("core", "language", "uk"));
  await gm.reload({ waitUntil: "domcontentloaded" });
  await gm.waitForFunction(() => game.ready && game.i18n.lang === "uk" && canvas.ready);
  await gm.locator("[data-invoice-manager]").click();
  const picker = gm.locator("[data-workspace-picker]");
  const trigger = picker.locator("summary");
  for (const width of [1440, 960]) {
    await gm.setViewportSize({ width, height: 900 });
    await trigger.press("Enter");
    const title = picker.locator("[data-layout-title]").first();
    await expect(title).toHaveText(wording.LayoutDefault);
    const input = picker.locator('input[name="layoutName"]');
    await input.fill(wording.LayoutDefault);
    await input.press("Enter");
    await expect(picker.getByRole("alert")).toHaveText(wording.LayoutReserved);
    await picker.locator(".invoices-layout-menu").screenshot({
      path: info.outputPath(width + ".png"),
      style: "#notifications {visibility: hidden}",
    });
    expect.soft(await title.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
    await input.press("Escape");
    await expect(trigger).toBeFocused();
  }
});
