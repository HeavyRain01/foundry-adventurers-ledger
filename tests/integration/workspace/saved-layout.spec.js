import { compose, seedActor } from "../helpers/invoice.js";
import { openLedger, closeLedger, splitPlayerReports } from "../helpers/manager.js";
import { expect, test } from "../helpers/world.js";

const menu = (ledger) => ledger.getByLabel("Layouts", { exact: true });
const button = (root, name) => root.getByRole("button", { name, exact: true });
const nameInput = (root) => root.getByRole("textbox", { name: "Layout name" });
const radio = (ledger, name) => ledger.getByRole("radio", { name: "Open " + name + " on launch" });
const ready = (ledger) =>
  expect(ledger.locator("[data-workspace-picker]")).not.toHaveAttribute("aria-busy", "true");

async function save(ledger, name) {
  await nameInput(ledger).fill(name);
  await button(ledger, "Save layout").click();
  await expect(button(ledger, name)).toHaveAttribute("aria-current", "true");
}

async function windowed(gm, ledger) {
  await button(ledger, "Exit full screen").click();
  await button(ledger, "Leave room for the Foundry sidebar").click();
  await gm.evaluate(() =>
    foundry.applications.instances
      .get("adventurers-ledger-manager")
      .setPosition({ width: 1016, height: 650, left: 64, top: 72 }),
  );
  await expect(ledger).toHaveCSS("left", "64px");
  await expect(ledger).toHaveCSS("width", "1016px");
}

async function chooseLaunch(ledger, info) {
  await menu(ledger).click();
  await failNextSave(ledger.page());
  await nameInput(ledger).fill("Market day");
  await button(ledger, "Save layout").click();
  await expect(ledger.locator("[data-layout-error]")).toContainText("Try again");
  await expect(nameInput(ledger)).toHaveValue("Market day");
  await save(ledger, "Market day");
  await ledger.page().mouse.move(0, 0);
  await expect(radio(ledger, "Default")).toBeChecked();
  const picker = ledger.locator(".invoices-layout-menu");
  await picker.screenshot({ path: info.outputPath("gm-picker.png") });
  await nameInput(ledger).fill("market DAY");
  await button(ledger, "Save layout").click();
  await expect(picker.getByRole("alert")).toContainText("taken");
  await failNextSave(ledger.page());
  await radio(ledger, "Default").press("ArrowDown");
  await expect(picker.getByRole("alert")).toContainText("Try again");
  await expect(radio(ledger, "Default")).toBeChecked();
  await radio(ledger, "Default").press("ArrowDown");
  await ready(ledger);
  await expect(radio(ledger, "Market day")).toBeChecked();
  await button(ledger, "Default").click();
  await expect(button(ledger, "Exit full screen")).toBeVisible();
}

async function checkRestored(gm, ledger, info) {
  await closeLedger(gm);
  await gm.setViewportSize({ width: 960, height: 600 });
  await openLedger(gm);
  await expect(ledger).toHaveCSS("left", "0px");
  await expect(ledger).toHaveCSS("top", "0px");
  await expect(ledger).toHaveCSS("height", "600px");
  await gm.screenshot({ path: info.outputPath("fitted.png") });
  await closeLedger(gm);
  await gm.setViewportSize({ width: 1444, height: 800 });
  await openLedger(gm);
  await expect(ledger).toHaveCSS("left", "64px");
  await expect(ledger).toHaveCSS("top", "72px");
  await expect(ledger).toHaveCSS("width", "1016px");
  await expect(ledger).toHaveCSS("height", "650px");
  await expect(button(ledger, "Leave room for the Foundry sidebar")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await gm.screenshot({ path: info.outputPath("restored.png") });
  await menu(ledger).click();
  await expect(button(ledger, "Market day")).toHaveAttribute("aria-current", "true");
  await menu(ledger).press("Escape");
  await expect(menu(ledger)).toBeFocused();
}

async function editAndDelete(ledger, info) {
  await menu(ledger).click();
  await ledger.getByLabel("Resize Ledger (arrow keys)").press("ArrowDown");
  await button(ledger, "Update “Market day”").click();
  const dialog = ledger.locator("dialog[open]");
  await expect(dialog).toContainText("Left 64, top 72");
  await dialog.screenshot({ path: info.outputPath("update.png") });
  await button(dialog, "Update layout").click();
  await expect(button(ledger, "Market day")).toHaveAttribute("aria-current", "true");
  await button(ledger, "Rename layout Market day").click();
  await nameInput(dialog).fill("Default");
  await button(dialog, "Rename").click();
  await expect(dialog.getByRole("alert")).toContainText("reserved");
  await nameInput(dialog).fill("Trading day");
  await button(dialog, "Rename").click();
  await expect(radio(ledger, "Trading day")).toBeChecked();
  const remove = button(ledger, "Delete layout Trading day");
  await remove.click();
  await button(dialog, "Cancel").click();
  await expect(remove).toBeFocused();
  await remove.click();
  await button(dialog, "Delete layout").click();
  await expect(remove).toHaveCount(0);
  await expect(radio(ledger, "Default")).toBeChecked();
  await expect(ledger).toHaveCSS("left", "64px");
}

test("GM saves a window, chooses startup, restores, updates, renames and deletes", async ({
  world,
}, info) => {
  const { gm } = world;
  await seedActor(gm);
  await gm.setViewportSize({ width: 1444, height: 800 });
  const ledger = await openLedger(gm);
  await expect(ledger.getByRole("separator")).toHaveCount(1);
  await windowed(gm, ledger);
  await chooseLaunch(ledger, info);
  await checkRestored(gm, ledger, info);
  await editAndDelete(ledger, info);
  await closeLedger(gm);
  await openLedger(gm);
  await expect(button(ledger, "Exit full screen")).toBeVisible();
  await expect(
    ledger.getByLabel("Pane 2 destination").locator("[aria-current=true]"),
  ).toHaveAttribute("value", "compose");
});

test("player launch restores personal panes until Default is explicitly selected", async ({
  world,
}, info) => {
  const player = await world.open("Payer");
  const ledger = await openLedger(player);
  await expect(ledger.locator('[data-manager-panel="pending"]')).toBeVisible();
  await playerReports(ledger);
  await menu(ledger).click();
  await save(ledger, "My ledger");
  await player.mouse.move(0, 0);
  await ledger.screenshot({ path: info.outputPath("player-layout.png") });
  await radio(ledger, "My ledger").check();
  await ready(ledger);
  await closeLedger(player);
  await directAlert(world.gm, player);
  await openLedger(player);
  await expect(ledger.locator('[data-manager-panel="statistics"]:visible')).toHaveCount(1);
  await menu(ledger).click();
  await radio(ledger, "Default").check();
  await ready(ledger);
  await closeLedger(player);
  await openLedger(player);
  await expect(ledger.locator('[data-manager-panel="pending"]')).toBeVisible();
  await expect(ledger.getByRole("separator")).toHaveCount(0);
});

async function playerReports(ledger) {
  await splitPlayerReports(ledger);
  await button(ledger, "Exit full screen").click();
  await ledger
    .page()
    .evaluate(() =>
      foundry.applications.instances
        .get("adventurers-ledger-manager")
        .setPosition({ width: 840, height: 688 }),
    );
}

async function directAlert(gm, player) {
  const seed = await seedActor(gm);
  const draft = await compose(gm, { ...seed, description: "Market dues", amount: 5 });
  await draft.locator("[data-player-alert] input[value=open]").check();
  await draft.locator("[data-direct-delivery]").click();
  await expect(
    player.locator('[data-manager-panel="pending"]:visible [data-issued-id] h2'),
  ).toHaveText("Market dues");
  await expect(player.locator("[data-manager-panel]:visible")).toHaveCount(1);
  await closeLedger(player);
}

async function failNextSave(gm) {
  await gm.evaluate(() => {
    const user = game.user;
    const setFlag = user.setFlag;
    user.setFlag = async function (scope, key, ...args) {
      if (scope === "adventurers-ledger" && key === "workspaceLayouts") {
        user.setFlag = setFlag;
        throw Error("Layout write failed");
      }
      return setFlag.call(this, scope, key, ...args);
    };
  });
}

test("Keep editing cancels both pane and window changes", async ({ world }) => {
  const { gm } = world;
  await seedActor(gm);
  const ledger = await openLedger(gm);
  await button(ledger, "Exit full screen").click();
  await ledger.getByLabel("Pane 1 destination").locator('[value="places"]').click();
  const places = ledger.locator('[data-manager-panel="places"]:visible');
  await button(places, "New Place").click();
  const field = places.getByRole("textbox", { name: "Name", exact: true });
  await field.fill("Unsaved inn");
  await menu(ledger).click();
  await button(ledger, "Default").click();
  await ledger.locator(".invoices-draft-dialog").getByText("Keep editing").click();
  await expect(field).toHaveValue("Unsaved inn");
  await expect(button(ledger, "Enter full screen")).toBeVisible();
  await expect(ledger).toHaveCSS("width", "960px");
});
