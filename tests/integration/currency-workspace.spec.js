import { checkPinnedActions } from "./helpers/sticky-actions.js";
import { dropCatalogDocument } from "./helpers/catalog.js";
import { chooseIcon } from "./helpers/currency-icons.js";
import { openCurrencies, ledgerDialog } from "./helpers/manager.js";
import { matchPaneWidth } from "./helpers/place-detail.js";
import { expect, test } from "./helpers/world.js";

const listActions = [
  "New Currency",
  "Statistics currencies",
  "Restore system defaults",
  "Save changes",
];

async function draftCurrency(pane) {
  await pane.getByRole("button", { name: "New Currency" }).click();
  await pane.getByLabel("Display label").fill("Guild marks");
  const path = pane.getByLabel("Actor field path");
  await path.fill("currency.gp");
  await pane.getByRole("button", { name: "Add to list" }).click();
  await expect(path).toBeFocused();
  await expect(pane.getByRole("alert")).toContainText("system.");
  await path.fill("system.currency.gp");
  await pane.getByRole("button", { name: "Add to list" }).click();
  await expect(pane.getByRole("button", { name: "Edit Guild marks" })).toBeFocused();
}

async function checkRestore(pane, info, dirty) {
  await pane.getByRole("button", { name: "Restore system defaults" }).click();
  const cancel = pane.getByRole("button", { name: "Cancel", exact: true });
  const restore = pane.getByRole("button", { name: "Restore system defaults", exact: true });
  await expect(cancel).toBeFocused();
  const first = await cancel.boundingBox();
  const second = await restore.boundingBox();
  const row = await pane.locator(".invoices-currency-confirmation__actions").boundingBox();
  expect(second.y).toBeCloseTo(first.y, 0);
  expect(second.x - first.x - first.width).toBeCloseTo(10, 0);
  expect(second.x + second.width).toBeCloseTo(row.x + row.width, 0);
  await expect(pane.getByText("Restoring also discards unsaved currency edits.")).toHaveCount(
    dirty ? 1 : 0,
  );
  await capturePane(pane, info, dirty ? "restore-draft-484" : "restore-defaults-484");
  await cancel.click();
}

async function undoAndRestore(pane, info) {
  await pane.getByRole("button", { name: "Delete Guild marks" }).click();
  await capturePane(pane, info, "pending-deletion-484");
  await pane.getByRole("button", { name: "Undo" }).click();
  await expect(pane.getByRole("button", { name: "Edit Guild marks" })).toBeFocused();
  await checkRestore(pane, info, true);
}

async function checkClose(ledger, pane) {
  await pane.getByRole("button", { name: "Edit Guild marks" }).click();
  await pane.getByLabel("Display label").fill("Unapplied edit");
  const refresh = ledger.locator(
    '[data-pane-controls][data-instance="currencies"] [data-pane-refresh]',
  );
  await refresh.click();
  await expect(refresh).toBeFocused();
  await expect(pane.getByLabel("Display label")).toHaveValue("Unapplied edit");
  await ledger.getByRole("button", { name: "Close Window" }).click();
  await pane.getByRole("button", { name: "Keep editing" }).click();
  await expect(pane.getByLabel("Display label")).toHaveValue("Unapplied edit");
  await ledger.getByRole("button", { name: "Close Window" }).click();
  await pane.getByRole("button", { name: "Discard and close" }).click();
  await expect(ledger).toBeHidden();
}

async function capturePane(pane, info, name) {
  await pane
    .page()
    .locator("#notifications .notification")
    .filter({ hasText: /screen resolution/i })
    .evaluateAll((notes) => notes.forEach((note) => note.click()));
  const path = info.outputPath(name + ".png");
  await pane.screenshot({ path });
  await info.attach(name, { path, contentType: "image/png" });
}

test("CUR-U01 currency drafts survive navigation and support validation, undo and close", async ({
  world,
}, info) => {
  const { gm } = world;
  const pane = await openCurrencies(gm);
  const ledger = ledgerDialog(gm);
  await ledger.getByLabel("Layouts", { exact: true }).click();
  await ledger.getByRole("button", { name: "Two columns" }).click();
  await matchPaneWidth(pane, gm, 484, 2);
  await checkRestore(pane, info, false);
  await draftCurrency(pane);
  for (const width of [452, 484]) {
    await checkPinnedActions(pane, listActions, width, info, "currency-draft");
  }
  await undoAndRestore(pane, info);
  await capturePane(pane, info, "currency-list-484");
  await ledger.getByLabel("Pane 1 destination").locator('[value="history"]').click();
  await ledger.getByLabel("Pane 1 destination").locator('[value="currencies"]').click();
  await expect(pane.getByRole("button", { name: "Edit Guild marks" })).toBeVisible();
  await gm.setViewportSize({ width: 540, height: 840 });
  await matchPaneWidth(pane, gm, 452);
  await pane.getByRole("button", { name: "Edit Guild marks" }).click();
  await capturePane(pane, info, "currency-form-452");
  await pane.getByRole("button", { name: "Cancel", exact: true }).click();
  await checkClose(ledger, pane);
  await gm.setViewportSize({ width: 1440, height: 1000 });
  await openCurrencies(gm);
  await expect(pane.getByRole("button", { name: "Edit Guild marks" })).toHaveCount(0);
});

async function captureSavedList(pane, gm, info) {
  const ledger = ledgerDialog(gm);
  await ledger.getByLabel("Layouts", { exact: true }).click();
  await ledger.getByRole("button", { name: "Two columns" }).click();
  await matchPaneWidth(pane, gm, 484, 2);
  await capturePane(pane, info, "saved-currency-list-484");
  await pane.getByRole("button", { name: "Edit Guild marks" }).click();
  await checkPinnedActions(pane, "Apply changes", 484, info, "currency-item-form");
}

async function failNextCurrencyWrite(gm) {
  await gm.evaluate(() => {
    const settings = game.settings;
    const original = settings.set;
    settings.set = function (scope, setting, ...args) {
      if (scope === "adventurers-ledger" && setting === "paymentCurrencies") {
        settings.set = original;
        throw Error("Fixture write failure");
      }
      return original.call(this, scope, setting, ...args);
    };
  });
}

test("CUR-U02 retry a failed currency save without losing the list draft", async ({
  world,
}, info) => {
  const { gm } = world;
  const pane = await openCurrencies(gm);
  await draftCurrency(pane);
  await pane.getByRole("button", { name: "Edit Guild marks" }).click();
  await pane.getByRole("combobox", { name: "Storage", exact: true }).selectOption("source");
  const uuid = await gm.evaluate(
    async () => (await foundry.documents.Item.create({ name: "Guild mark", type: "loot" })).uuid,
  );
  await dropCatalogDocument(pane.locator("[data-currency-drop]"), uuid);
  await expect(pane.locator("[data-currency-drop]")).toContainText("Guild mark");
  await pane.getByLabel("Item quantity path").fill("system.quantity");
  await chooseIcon(gm, pane.locator("form"));
  await pane.getByRole("button", { name: "Apply changes" }).click();
  await checkPinnedActions(pane, listActions, 1024, info, "currency-wide");
  await failNextCurrencyWrite(gm);
  await pane.getByRole("button", { name: "Save changes" }).click();
  await expect(pane.getByRole("alert")).toContainText("Save failed");
  await checkPinnedActions(pane, "Retry", 484, info, "failed-save");
  await pane.getByRole("button", { name: "Retry" }).click();
  await expect(pane.getByRole("button", { name: "Save changes" })).toBeDisabled();
  await gm.reload();
  await gm.waitForFunction(() => game.ready);
  await openCurrencies(gm);
  await expect(pane.getByRole("button", { name: "Edit Guild marks" })).toBeVisible();
  await captureSavedList(pane, gm, info);
});

test("New currency accepts a keyboard Item choice and keeps it after an invalid drop", async ({
  world,
}) => {
  const gm = world.gm;
  const pane = await openCurrencies(gm);
  const uuid = await gm.evaluate(
    async () => (await foundry.documents.Item.create({ name: "Trade seal", type: "loot" })).uuid,
  );
  await pane.getByRole("button", { name: "New Currency" }).click();
  await pane.getByLabel("Display label").fill("Trade seals");
  await pane.getByRole("combobox", { name: "Storage", exact: true }).selectOption("source");
  const drop = pane.locator("[data-currency-drop]");
  await pane.getByRole("button", { name: "Add to list" }).click();
  await expect(drop).toBeFocused();
  await drop.press("Enter");
  const picker = gm.getByRole("dialog", { name: "Drop or choose an Item" });
  await picker.locator('[name="worldItem"]').selectOption(uuid);
  await picker.getByRole("button", { name: "Choose item", exact: true }).press("Enter");
  await expect(drop).toBeFocused();
  await expect(drop).toContainText("Trade seal");
  await drop.evaluate((button) => {
    const transfer = new DataTransfer();
    transfer.setData("text/plain", JSON.stringify({ type: "Actor", uuid: "Actor.missing" }));
    button.dispatchEvent(new DragEvent("drop", { bubbles: true, dataTransfer: transfer }));
  });
  await expect(drop).toContainText("Trade seal");
  await pane.getByRole("button", { name: "Add to list" }).click();
  await expect(pane.getByRole("button", { name: "Edit Trade seals" })).toBeVisible();
});
