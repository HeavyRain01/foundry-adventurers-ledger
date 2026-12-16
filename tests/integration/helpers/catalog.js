import { selectPlaceService } from "./place-switch.js";
import { selectEntry } from "./catalog-choice.js";
export { selectEntry };
import { chooseRecipient } from "./recipients.js";
import { expect } from "@playwright/test";
import { ledgerDialog, openManager } from "./manager.js";

export function seedJournal(gm) {
  return gm.evaluate(
    async () =>
      (
        await foundry.documents.JournalEntry.create({
          name: "Private inn notes",
          ownership: { default: 0 },
        })
      ).id,
  );
}

export async function expectPrivateJournal(gm, journalId, payerId) {
  expect(
    await gm.evaluate(
      ({ journalId, payerId }) =>
        game.journal.get(journalId).testUserPermission(game.users.get(payerId), "LIMITED"),
      { journalId, payerId },
    ),
  ).toBe(false);
}

export async function openCatalog(gm) {
  return openCatalogSection(await openManager(gm), "Services");
}

export async function openCatalogSection(manager, destination) {
  await manager
    .getByRole("navigation", { name: "Pane 1 destination" })
    .getByRole("button", { name: destination, exact: true })
    .click();
  return manager;
}

export async function addVariation(manager, service, variation, configure) {
  await manager.getByRole("button", { name: service }).click();
  await manager.locator(".invoices-detail-heading [data-catalog-edit-inline]").click();
  const form = manager.getByRole("form", { name: "Edit Service" });
  await form.getByRole("button", { name: "Add variation", exact: true }).click();
  const editor = form.locator(".invoices-variation-editor");
  await editor.locator('[name="variationName"]').fill(variation);
  await configure?.(editor);
  await editor.getByRole("button", { name: "Add to service" }).click();
  await saveEntry(form);
  await expect(manager.getByRole("button", { name: variation, exact: true })).toBeVisible();
  await manager
    .locator('[data-manager-panel="catalog"]')
    .getByRole("button", { name: "Services", exact: true })
    .click();
}

export async function configurePlace(places) {
  await expect(places.getByText("No services are linked to this place.")).toBeVisible();
  await places.getByRole("button", { name: "Edit East gate" }).click();
  const form = places.getByRole("form", { name: "Edit Place" });
  await selectPlaceService(form, "Stable hire");
  await form.locator("[data-place-disclosure]").click();
  await form.getByRole("button", { name: "Edit Overnight" }).click();
  const editor = form.locator(".invoices-variation-editor");
  await editor.getByRole("combobox", { name: "Price", exact: true }).selectOption("custom");
  await addServiceCurrency(editor, "gp", "10");
  await editor.getByRole("button", { name: "Apply changes" }).click();
  await saveEntry(form);
  await expect(places.getByText("1 variation with overrides")).toBeVisible();
  await places.getByRole("button", { name: "Stable hire", exact: true }).click();
}

export async function revertPlaceVariation(places) {
  await places.getByRole("button", { name: "East gate", exact: true }).click();
  await places.getByRole("button", { name: "Edit East gate" }).click();
  const form = places.getByRole("form", { name: "Edit Place" });
  await form.locator("[data-place-disclosure]").click();
  await form.getByRole("button", { name: "Reset override for Overnight" }).click();
  const reset = places.page().getByRole("dialog", { name: "Reset override?" });
  await reset.getByRole("button", { name: "Reset override" }).click();
  await saveEntry(form);
  await expect(places.getByText("0 variations with overrides")).toBeVisible();
}

export async function renameAndArchiveService(manager, entryName, nextName) {
  await manager.getByRole("button", { name: entryName }).click();
  await manager.locator("[data-catalog-edit-inline]").first().click();
  const form = manager.locator("[data-catalog-fields]").locator("..");
  await form.getByLabel("Name", { exact: true }).fill(nextName);
  await saveEntry(form);
  await manager.getByRole("button", { name: `Edit ${nextName}`, exact: true }).click();
  await archiveService(form);
  await expect(manager.getByRole("button", { name: "New Service", exact: true })).toBeVisible();
}

export async function archiveService(form) {
  await form.getByRole("button", { name: "Archive service" }).click();
  await form
    .page()
    .getByRole("dialog", { name: "Archive service?" })
    .getByRole("button", { name: "Archive service", exact: true })
    .click();
}

export async function saveEntry(editor) {
  const name =
    /^(Save|Save service|Save place|Create service|Create place|Create Category|Save changes)$/;
  await editor.getByRole("button", { name }).click();
  await expect(editor).toBeHidden();
}

export async function createNamedEntry(manager, kind, name, fill) {
  const title = `New ${kind}`;
  await manager.getByRole("button", { name: title, exact: true }).click();
  const editor = ["Service", "Place", "Category"].includes(kind)
    ? manager.getByRole("form", { name: title, exact: true })
    : manager.page().getByRole("dialog", { name: title, exact: true });
  await editor.locator('input[name="name"]').fill(name);
  await fill?.(editor);
  await saveEntry(editor);
}

export async function addNamedEntry(manager, kind, name, fill) {
  await createNamedEntry(manager, kind, name, fill);
  if (kind === "Category") await manager.locator("[data-card-collection]").click();
  const label = kind === "Place attachment" ? name : new RegExp(`^${name} \\(`);
  await expect(manager.getByRole("button", { name: label }).first()).toBeVisible();
}

export async function addParameter(editor, name, type, choices) {
  await editor.getByRole("button", { name: "Add input", exact: true }).click();
  await editor.getByLabel("Input name").last().fill(name);
  await editor.getByLabel("Input type").last().selectOption(type);
  if (choices) await editor.getByLabel("Choices separated by commas").last().fill(choices);
}

export async function dropCatalogDocument(target, uuid) {
  await target.evaluate(async (dropArea, documentUuid) => {
    const document = await foundry.utils.fromUuid(documentUuid);
    const transfer = new DataTransfer();
    transfer.setData("text/plain", JSON.stringify(document.toDragData()));
    dropArea.dispatchEvent(new DragEvent("drop", { bubbles: true, dataTransfer: transfer }));
  }, uuid);
}

export async function dropFromDirectory(target, tab, entryId) {
  const page = target.page();
  const sidebar = ledgerDialog(page).getByRole("button", {
    name: "Leave room for the Foundry sidebar",
  });
  await sidebar.click();
  await expect(sidebar).toHaveAttribute("aria-pressed", "true");
  await page.locator(`#sidebar-tabs [data-tab="${tab}"]`).click();
  await page.locator(`[data-entry-id="${entryId}"]`).dragTo(target);
  await sidebar.click();
}

export async function chooseServiceImage(editor, imagePath) {
  await editor.locator("[data-service-image]").click();
  const picker = editor.page().locator("#file-picker");
  await picker.locator('[name="file"]').fill(imagePath);
  await picker.getByRole("button", { name: "Select File", exact: true }).click();
  const preview = editor.locator("[data-service-image-preview]");
  await expect(preview).toHaveAttribute("src", imagePath);
  await expect.poll(() => preview.evaluate((image) => image.naturalWidth)).toBeGreaterThan(0);
}

export async function openServiceComposer(manager, actorId, service, index = 0) {
  await manager.getByRole("button", { name: "Compose", exact: true }).click();
  await manager.getByRole("radio", { name: "Service quote", exact: true }).check();
  const composer = manager.locator("[data-service-composer]");
  await chooseRecipient(composer, actorId);
  await selectEntry(composer, "Service", service, index);
  return composer;
}

export async function sendService(composer) {
  const review = composer.page().getByRole("dialog", { name: "Review transaction" });
  await review.getByRole("button", { name: "Send to 1 recipient" }).click();
  await expect(review).toBeHidden();
}

export async function saveLegacyTableSource(page, name, tableId) {
  await page.evaluate(
    async ({ name, tableId }) => {
      const moduleId = "adventurers-ledger";
      const journal = game.journal.find((document) => {
        const stored = document.getFlag(moduleId, "catalogEntry");
        return stored?.name === name;
      });
      const entry = structuredClone(journal.getFlag(moduleId, "catalogEntry"));
      entry.version = 1;
      entry.terms.source = { type: "table", tableId };
      await journal.setFlag(moduleId, "catalogEntry", entry);
    },
    { name, tableId },
  );
}

export function serviceDescription(editor) {
  return editor.locator("[data-invoice-description] [contenteditable=true]");
}

export async function addServiceCurrency(editor, label, amount) {
  const columns = editor.locator("[data-catalog-prices] [data-currency-columns]");
  if (await columns.count()) {
    const input = columns.locator('[data-currency-amount*="system.currency.' + label + '"]');
    await input.fill(amount);
    return input;
  }
  await editor.locator("[data-catalog-add-currency]").click();
  const row = editor.locator("[data-catalog-price-lines] > div").last();
  const currency = row.getByRole("combobox", { name: "Currency", exact: true });
  await expect(currency).toBeFocused();
  await expect(row.getByRole("textbox", { name: "Qty" })).toHaveValue("1");
  await currency.selectOption({ label });
  await row.getByRole("textbox", { name: "Qty" }).fill(amount);
  return row;
}
