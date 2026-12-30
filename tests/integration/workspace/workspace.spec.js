import { setCustomDescription } from "../helpers/quote-description.js";
import { seedActor } from "../helpers/invoice.js";
import { captureManagerUI, closeLedger, openLedger } from "../helpers/manager.js";
import { divider, dividerWidth, verifyDivider } from "../helpers/workspace-sizing.js";
import { expect, test } from "../helpers/world.js";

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

async function seedLegacyLayout(gm) {
  await gm.evaluate(() =>
    game.user.setFlag("adventurers-ledger", "workspaceLayouts", {
      saved: [
        {
          name: "Legacy",
          layout: {
            columns: 3,
            panes: ["compose", "places", "categories"],
            widths: [75, 50, 50],
            collapsed: false,
          },
        },
      ],
    }),
  );
}

async function configureLayout(manager, gm, info) {
  await manager.getByLabel("Layouts", { exact: true }).click();
  await manager.getByRole("button", { name: "Two columns" }).click();
  await expect(manager.getByRole("separator")).toHaveCount(1);
  await captureManagerUI(gm, info, "workspace-two-panes");
  await manager.getByLabel("Layouts", { exact: true }).click();
  await manager.getByRole("button", { name: "Legacy", exact: true }).click();
  await expect(pane(manager, 1).locator("[aria-current=true]")).toHaveAttribute("value", "places");
  await expect(pane(manager, 2).locator("[aria-current=true]")).toHaveAttribute(
    "value",
    "categories",
  );
  const error = (await dividerWidth(manager)) - 1.5 * (await dividerWidth(manager, 1));
  expect(Math.abs(error)).toBeLessThanOrEqual(2);
  await verifyDivider(manager, gm, info);
  await manager.getByLabel("Layouts", { exact: true }).click();
  await manager.getByRole("switch", { name: "Show labels" }).click();
  await saveLayout(manager, "Market day");
}

async function switchLayouts(manager, gm, info) {
  const draft = manager.locator("[data-description-saved]");
  await manager.getByRole("button", { name: "Focus", exact: true }).click();
  await expect(manager.getByRole("separator")).toHaveCount(0);
  await manager.getByLabel("Layouts", { exact: true }).click();
  await saveLayout(manager, "Focused");
  const marketDay = manager.getByRole("button", { name: "Market day", exact: true });
  await marketDay.press("Enter");
  await expect(marketDay).toBeHidden();
  await expect(manager.getByLabel("Layouts", { exact: true })).toBeFocused();
  await manager.getByLabel("Layouts", { exact: true }).click();
  await expect(marketDay).toHaveAttribute("aria-current", "true");
  await expect(manager.getByRole("button", { name: "Three columns" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await captureManagerUI(gm, info, "saved-layout-picker");
  await manager.getByLabel("Layouts", { exact: true }).click();
  const market = pane(manager, 1);
  await expect(market.locator("[aria-current=true]")).toHaveAttribute("value", "places");
  const swap = market.getByRole("button", { name: "Swap pane 2 with next pane" });
  await swap.press("Enter");
  await expect(swap).toBeFocused();
  await expect(
    manager.locator("[data-workspace-saved] button[value='Market day']"),
  ).toHaveAttribute("aria-current", "false");
  await expect(market.locator("[aria-current=true]")).toHaveAttribute("value", "categories");
  await expect(draft).toHaveText("Draft for the market");
  await captureManagerUI(gm, info, "saved-layout-three-panes");
}

async function narrowLayout(manager, gm, info) {
  const draft = manager.locator("[data-description-saved]");
  await divider(manager).focus();
  await gm.setViewportSize({ width: 824, height: 760 });
  await expect(manager.getByRole("separator")).toHaveCount(0);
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
  await expect(draft).toHaveText("Draft for the market");
  await captureManagerUI(gm, info, "workspace-narrow-focus");
  await gm.setViewportSize({ width: 1920, height: 1000 });
  await expect(manager.getByRole("separator")).toHaveCount(2);
  await expect(draft).toHaveText("Draft for the market");
}

async function reopenLayout(manager, gm, width) {
  await manager.getByLabel("Layouts", { exact: true }).click();
  await saveLayout(manager, "Reopen");
  await manager.getByRole("radio", { name: "Open Reopen on launch" }).check();
  await closeLedger(gm);
  await gm.setViewportSize({ width: 1920, height: 1000 });
  await openLedger(gm);
  await expect(divider(manager)).toHaveAttribute("aria-valuenow", String(width));
  await expect(pane(manager, 1).locator("[aria-current=true]")).toHaveAttribute(
    "value",
    "categories",
  );
  await expect(manager.locator("[data-description-saved]")).toHaveText("Draft for the market");
  await manager.getByLabel("Layouts", { exact: true }).click();
  await expect(manager.getByRole("switch", { name: "Show labels" })).toHaveAttribute(
    "aria-checked",
    "false",
  );
}

test("INV-U01 named layouts, pane swaps, resizing and narrow focus retain a draft", async ({
  world,
}, info) => {
  const { gm } = world;
  await gm.setViewportSize({ width: 1920, height: 1000 });
  await seedActor(gm);
  await seedLegacyLayout(gm);
  const manager = await openLedger(gm);
  await expect(manager.locator("[data-compose-view=guided]")).toBeChecked();
  await manager.locator("[data-compose-view=full]").check();
  await setCustomDescription(manager, "Draft for the market");
  await captureManagerUI(gm, info, "workspace-labelled-panes");
  await configureLayout(manager, gm, info);
  await switchLayouts(manager, gm, info);
  const width = await dividerWidth(manager);
  await narrowLayout(manager, gm, info);
  await reopenLayout(manager, gm, width);
  await captureManagerUI(gm, info, "final-ui");
  await gm.reload();
  await gm.waitForFunction(() => game.ready);
  await openLedger(gm);
  await expect(manager.locator("[data-compose-view=full]")).toBeChecked();
  await expect(divider(manager)).toHaveAttribute("aria-valuenow", String(width));
  await expect(pane(manager, 1).locator("[aria-current=true]")).toHaveAttribute(
    "value",
    "categories",
  );
});
