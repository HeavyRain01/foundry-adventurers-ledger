import { matchPaneWidth } from "./place-detail.js";
import { captureUI } from "./evidence.js";
import { openCurrencies } from "./manager.js";
import { expect } from "./world.js";

const CUSTOM_ICON = "icons/commodities/currency/coin-inset-crown-gold.webp";

async function expectIcon(row, path) {
  const preview = row.locator("[data-currency-icon-preview]");
  await expect(preview).toHaveAttribute("src", path);
  await expect.poll(() => preview.evaluate((image) => image.naturalWidth)).toBeGreaterThan(0);
}

async function save(editor) {
  await editor.getByRole("button", { name: "Apply changes" }).click();
  const save = editor.getByRole("button", { name: "Save changes" });
  await save.click();
  await expect(save).toBeDisabled();
}

export async function chooseIcon(gm, row) {
  await row.getByRole("button", { name: /Choose image|Change image/i }).click();
  const picker = gm.locator("#file-picker");
  await picker.locator('[data-tab="public"]').click();
  await expect(picker.getByText("icons", { exact: true })).toBeVisible();
  const target = picker.locator('[name="target"]');
  await target.fill("icons/commodities/currency");
  await target.press("Enter");
  const file = picker.locator(`[data-action="pickFile"][data-path="${CUSTOM_ICON}"]`);
  const otherFile = picker.locator('[data-action="pickFile"][data-path$="/coin-plain-gold.webp"]');
  await expect(otherFile).toBeVisible();
  await picker.locator('[name="filter"]').fill("coin-inset-crown-gold");
  await expect(otherFile).toBeHidden();
  await file.click();
  await picker.getByRole("button", { name: "Select File", exact: true }).click();
}

async function verifyFractionalOption(row, field) {
  const fractional = row.getByLabel("Allow fractional quantities");
  if (field === "system.currency.crown") await expect(fractional).toBeChecked();
  else {
    await expect(fractional).toBeDisabled();
    await expect(fractional).not.toBeChecked();
  }
}

export async function verifyCurrencyIcon(gm, info, field, defaultIcon) {
  const editor = await openCurrencies(gm);
  const edit = currencyEdit(editor, field);
  await edit.click();
  const row = editor.locator("form");
  await verifyFractionalOption(row, field);
  if (field === "gp") await captureNarrowCoin(gm, editor, info);
  const reset = row.getByRole("button", { name: "Use default" });
  await checkChosenIcon(gm, row, reset, defaultIcon, info);
  await save(editor);
  await gm.reload();
  await gm.waitForFunction(() => game.ready);
  await openCurrencies(gm);
  await edit.click();
  await expectIcon(row, CUSTOM_ICON);
  await reset.click();
  await expectIcon(row, defaultIcon);
  await save(editor);
  await openCurrencies(gm);
  await edit.click();
  await expectIcon(row, defaultIcon);
  await expect(reset).toBeDisabled();
  await row.getByRole("button", { name: "Cancel" }).click();
  await editor.getByRole("button", { name: "New Currency" }).click();
  await expectIcon(row, "icons/commodities/currency/coins-plain-stack-gold.webp");
  await gm.locator(".invoices-workspace").getByRole("button", { name: "Close Window" }).click();
  await expect(editor).toBeHidden();
}

async function captureNarrowCoin(gm, editor, info) {
  const viewport = gm.viewportSize();
  await gm.setViewportSize({ width: 600, height: 840 });
  await matchPaneWidth(editor, gm, 452);
  await gm
    .locator("#notifications .notification")
    .filter({ hasText: /screen resolution/i })
    .evaluateAll((notes) => notes.forEach((note) => note.click()));
  const path = info.outputPath("currency-pf2e-452.png");
  await editor.screenshot({ path });
  await info.attach("PF2e coin form at 452 px", { path, contentType: "image/png" });
  await matchPaneWidth(editor, gm, 412);
  await info.attach("integer-only-currency", {
    body: await editor.screenshot(),
    contentType: "image/png",
  });
  await gm.setViewportSize(viewport);
}
function currencyEdit(editor, field) {
  return editor
    .locator("[data-currency-row]")
    .filter({ hasText: field })
    .first()
    .getByRole("button", { name: /^Edit / });
}

async function checkChosenIcon(gm, row, reset, defaultIcon, info) {
  await expectIcon(row, defaultIcon);
  await expect(reset).toBeDisabled();
  await chooseIcon(gm, row);
  await expectIcon(row, CUSTOM_ICON);
  await captureUI(gm, info, "custom-currency-icon");
}
