import { expect } from "@playwright/test";
import { openSettings } from "./invoice.js";

export async function expectCatalogFolders(gm) {
  const placements = await gm.evaluate(() => {
    const catalog = game.journal.filter((journal) =>
      journal.getFlag("adventurers-ledger", "catalogEntry"),
    );
    return Object.fromEntries(
      catalog.map((journal) => {
        const entry = JSON.parse(journal.getFlag("adventurers-ledger", "catalogEntry"));
        return [entry.kind, journal.folder?.name];
      }),
    );
  });
  expect(placements).toEqual({
    category: "Categories",
    place: "Places",
    service: "Services",
    attachment: "Place Attachments",
    variant: "Variants",
    placeVariant: "Variants",
  });
}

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
  await openSettings(gm);
  await gm.getByRole("button", { name: "Transaction catalog" }).click();
  return gm.getByRole("dialog", { name: "Transaction catalog" });
}

export async function editEntry(manager, kind, entryName) {
  if (entryName) {
    await manager.getByRole("button", { name: entryName }).click();
  } else {
    const summary = manager.locator("summary").filter({ hasText: new RegExp(`^${kind}$`) });
    const section = summary.locator("..");
    if ((await section.getAttribute("open")) === null) await summary.click();
    await section.getByRole("button", { name: `New ${kind}`, exact: true }).click();
  }
  return manager
    .page()
    .getByRole("dialog", { name: `${entryName ? "Edit" : "New"} ${kind}`, exact: true });
}

export async function saveEntry(editor) {
  await editor.getByRole("button", { name: "Save", exact: true }).click();
  await expect(editor).toBeHidden();
}

export async function addNamedEntry(manager, kind, name, fill = async () => {}) {
  const editor = await editEntry(manager, kind);
  await editor.getByLabel("Name", { exact: true }).fill(name);
  await fill(editor);
  await saveEntry(editor);
  await expect(
    manager.getByRole("button", { name: new RegExp(`^${name} \\(`) }).first(),
  ).toBeVisible();
}

export async function selectEntry(dialog, field, pattern, index = 0) {
  const select = dialog.getByRole("combobox", { name: new RegExp(`^${field}\\b`) });
  const option = select.locator("option").filter({ hasText: pattern }).nth(index);
  const entryId = await option.getAttribute("value");
  await select.selectOption(entryId);
  return entryId;
}

export async function openServiceComposer(manager, actorId, service, index = 0) {
  await manager.getByRole("button", { name: "Send a service transaction" }).click();
  const composer = manager.page().getByRole("dialog", { name: "Send a service transaction" });
  await composer.getByRole("combobox", { name: /^Actor\b/ }).selectOption(actorId);
  await selectEntry(composer, "Service", service, index);
  return composer;
}

export async function sendService(composer) {
  await composer.getByRole("button", { name: "Send", exact: true }).click();
  await expect(composer).toBeHidden();
}
