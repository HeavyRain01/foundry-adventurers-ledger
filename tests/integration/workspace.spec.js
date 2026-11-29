import { seedActor } from "./helpers/invoice.js";
import { captureManagerUI, openManager } from "./helpers/manager.js";
import { expect, test } from "./helpers/world.js";

function pane(manager, index) {
  return manager.locator("[data-pane-controls]").nth(index);
}

async function saveLayout(manager, label) {
  await manager.getByRole("textbox", { name: "Layout name" }).fill(label);
  await manager.getByRole("button", { name: "Save layout" }).click();
  const saved = manager.getByRole("list", { name: "Saved layouts" });
  await expect(saved.getByRole("button", { name: label, exact: true })).toHaveAttribute(
    "aria-current",
    "true",
  );
}

async function configureLayout(manager) {
  await manager.getByText("Layouts", { exact: true }).click();
  await manager.getByRole("button", { name: "Three columns" }).click();
  await pane(manager, 1).getByRole("combobox").selectOption("places");
  await pane(manager, 2).getByRole("combobox").selectOption("categories");
  const width = pane(manager, 0).getByRole("slider");
  await width.focus();
  await width.press("End");
  await expect(width).toHaveValue("75");
  await manager.getByRole("button", { name: "Toggle sidebar labels" }).click();
  await saveLayout(manager, "Market day");
}

async function switchLayouts(manager, gm, info) {
  const draft = manager.getByRole("textbox", { name: "Description" });
  await manager.getByRole("button", { name: "Focus", exact: true }).click();
  await saveLayout(manager, "Focused");
  const marketDay = manager.getByRole("button", { name: "Market day", exact: true });
  await marketDay.press("Enter");
  await expect(marketDay).toBeFocused();
  await expect(marketDay).toHaveAttribute("aria-current", "true");
  await expect(manager.getByRole("button", { name: "Three columns" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await captureManagerUI(gm, info, "saved-layout-picker");
  await manager.getByText("Layouts", { exact: true }).click();
  const market = pane(manager, 1);
  await expect(market.getByRole("combobox")).toHaveValue("places");
  const swap = market.getByRole("button", { name: "Swap pane 2 with next pane" });
  await swap.press("Enter");
  await expect(swap).toBeFocused();
  await expect(
    manager.locator("[data-workspace-saved] button[value='Market day']"),
  ).toHaveAttribute("aria-current", "false");
  await expect(market.getByRole("combobox")).toHaveValue("categories");
  await expect(draft).toHaveValue("Draft for the market");
  await captureManagerUI(gm, info, "saved-layout-three-panes");
}

async function narrowLayout(manager, gm, info) {
  const draft = manager.getByRole("textbox", { name: "Description" });
  await gm.setViewportSize({ width: 760, height: 760 });
  const narrow = manager.locator(".invoices-narrow-panes");
  const categories = narrow.getByRole("button", { name: "Categories" });
  await expect(narrow.getByRole("button", { name: "Compose" })).toBeFocused();
  await categories.press("Enter");
  await expect(categories).toHaveAttribute("aria-pressed", "true");
  await expect(categories).toBeFocused();
  await expect(manager.locator("[data-manager-panel=categories]")).toBeVisible();
  await expect(draft).toBeHidden();
  await narrow.getByRole("button", { name: "Compose" }).click();
  await expect(draft).toHaveValue("Draft for the market");
  await captureManagerUI(gm, info, "workspace-narrow-focus");
}

async function reopenLayout(manager, gm) {
  await expect
    .poll(() =>
      gm.evaluate(() => game.user.getFlag("adventurers-ledger", "workspaceLayouts")?.layout),
    )
    .toMatchObject({
      panes: ["compose", "categories", "places"],
      widths: [75, 50, 50],
      collapsed: true,
    });
  await manager.getByRole("button", { name: "Close Window" }).click();
  await gm.setViewportSize({ width: 1440, height: 1000 });
  await openManager(gm);
  await expect(pane(manager, 0).getByRole("slider")).toHaveValue("75");
  await expect(pane(manager, 1).getByRole("combobox")).toHaveValue("categories");
  await expect(manager.getByRole("textbox", { name: "Description" })).toHaveValue(
    "Draft for the market",
  );
  await expect(manager.getByRole("button", { name: "Toggle sidebar labels" })).toHaveAttribute(
    "aria-expanded",
    "false",
  );
}

test("INV-U01 named layouts, pane swaps, resizing and narrow focus retain a draft", async ({
  world,
}, info) => {
  const { gm } = world;
  await seedActor(gm);
  const manager = await openManager(gm);
  await manager.getByRole("textbox", { name: "Description" }).fill("Draft for the market");
  await captureManagerUI(gm, info, "workspace-expanded-sidebar");
  await configureLayout(manager);
  await switchLayouts(manager, gm, info);
  await narrowLayout(manager, gm, info);
  await reopenLayout(manager, gm);
  await captureManagerUI(gm, info, "final-ui");
});
