import { seedActor } from "../helpers/invoice.js";
import { catalogRecord } from "../helpers/service-list.js";
import { openLedger } from "../helpers/manager.js";
import { expect, test } from "../helpers/world.js";

async function verifyMenu(ledger, columns, info) {
  const menu = ledger.getByLabel("Layouts", { exact: true });
  await menu.click();
  for (const [index, name] of ["Focus", "Two columns", "Three columns"].entries()) {
    const option = ledger.getByRole("button", { name, exact: true });
    await expect(option).toHaveJSProperty("disabled", index + 1 > columns);
    await expect(option).toHaveAttribute("aria-pressed", String(index + 1 === columns));
  }
  await expect(ledger.getByRole("button", { name: "All three", exact: true })).toHaveJSProperty(
    "disabled",
    false,
  );
  await ledger.screenshot({ path: info.outputPath("columns-" + columns + ".png") });
  await menu.click();
}

async function configure(ledger) {
  const menu = ledger.getByLabel("Layouts", { exact: true });
  await menu.click();
  await ledger.getByRole("button", { name: "Three columns", exact: true }).click();
  await ledger.getByLabel("Pane 1 destination").locator('[value="statistics"]').click();
  await ledger.getByLabel("Pane 2 destination").locator('[value="compose"]').click();
  await ledger.getByLabel("Pane 3 destination").locator('[value="categories"]').click();
  await menu.click();
  await ledger.getByLabel("Layout name").fill("All three");
  await ledger.getByRole("button", { name: "Save layout", exact: true }).click();
  await menu.click();
  await ledger.locator('[data-manager-panel="categories"] button:visible').first().focus();
}

async function resizeLedger(page, width) {
  await page.evaluate(
    (width) =>
      foundry.applications.instances
        .get("adventurers-ledger-manager")
        .setPosition({ width, height: 960, left: 0, top: 0 }),
    width,
  );
}

test("GM presets follow usable pane width and restore the preferred layout", async ({
  world,
}, info) => {
  const page = world.gm;
  await page.setViewportSize({ width: 1700, height: 960 });
  await seedActor(page);
  const ledger = await openLedger(page);
  await configure(ledger);
  await ledger.getByRole("button", { name: "Exit full screen" }).click();
  await resizeLedger(page, 1180);
  await verifyMenu(ledger, 2, info);
  await expect(ledger.locator('[data-manager-panel="categories"]')).toBeVisible();
  await expect(ledger.locator('[data-manager-panel="compose"]')).toBeVisible();
  await expect(ledger.locator('[data-manager-panel="statistics"]:visible')).toHaveCount(0);
  await page.setViewportSize({ width: 820, height: 960 });
  await resizeLedger(page, 820);
  await verifyMenu(ledger, 1, info);
  await expect(ledger.locator('[data-manager-panel="categories"]')).toBeVisible();
  await page.setViewportSize({ width: 1700, height: 960 });
  await resizeLedger(page, 1700);
  await verifyMenu(ledger, 3, info);
  await expect(ledger.getByRole("separator")).toHaveCount(2);
});

async function seedMarket(gm) {
  await seedActor(gm);
  await catalogRecord(gm, { kind: "service", name: "Guild courier delivery" });
  await catalogRecord(gm, { kind: "place", name: "Courier Guild Hall" });
  await gm.evaluate(() => {
    const layout = {
      columns: 2,
      panes: ["catalog", "places", "history"],
      widths: [1, 1, 1],
      collapsed: true,
    };
    const frame = {
      fullScreen: false,
      sidebar: false,
      width: 1016,
      height: 650,
      left: 64,
      top: 72,
    };
    return game.user.setFlag("adventurers-ledger", "workspaceLayouts", {
      saved: [
        { name: "Default", layout },
        { name: "Market day", layout: { ...layout, frame } },
      ],
    });
  });
}

function marketEvidence(info, name) {
  return { style: "#tooltip { visibility: hidden }", path: info.outputPath(name + ".png") };
}

test("Market day fits a small screen and keeps a personal legacy Default distinct", async ({
  world,
}, info) => {
  const { gm } = world;
  await seedMarket(gm);
  await gm.setViewportSize({ width: 960, height: 600 });
  const ledger = await openLedger(gm);
  const menu = ledger.getByLabel("Layouts", { exact: true });
  const load = (name) => ledger.getByRole("button", { name, exact: true }).click();
  await menu.click();
  await expect(ledger.getByRole("radio", { name: "Open Default on launch" })).toBeChecked();
  await load("Default (personal)");
  await expect(ledger.locator('[data-manager-panel="places"]:visible')).toHaveCount(1);
  await menu.click();
  await load("Market day");
  await expect(ledger).toHaveCSS("width", "960px");
  await expect(ledger).toHaveCSS("height", "600px");
  await expect(ledger.getByRole("separator")).toHaveCount(1);
  await ledger.screenshot(marketEvidence(info, "market-fit"));
  await gm.setViewportSize({ width: 1444, height: 800 });
  await menu.click();
  await load("Market day");
  await expect(ledger).toHaveCSS("left", "64px");
  await expect(ledger).toHaveCSS("top", "72px");
  await load("Leave room for the Foundry sidebar");
  await gm.screenshot(marketEvidence(info, "market"));
});
