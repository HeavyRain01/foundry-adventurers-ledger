import { expect } from "@playwright/test";

export async function catalogRecord(gm, fields) {
  return gm.evaluate(async (entry) => {
    const journal = await foundry.documents.JournalEntry.create({
      name: entry.name,
      ownership: { default: 0 },
      flags: { "adventurers-ledger": { catalogEntry: JSON.stringify({ version: 2, ...entry }) } },
    });
    return journal.id;
  }, fields);
}

export async function seedServices(gm, actorId, journalId) {
  const categoryId = await catalogRecord(gm, { kind: "category", name: "Travel" });
  const extraId = await catalogRecord(gm, { kind: "category", name: "Delivery" });
  const draft = {
    kind: "service",
    name: "Courier",
    journalId,
    categoryId,
    parameters: [{ name: "parcel", type: "number" }],
    terms: {
      source: { type: "text", text: "Deliver a sealed parcel." },
      price: [{ tender: '["actor","system.currency.gp",null,null]', parameter: "parcel" }],
      rewards: [{ uuid: `Actor.${actorId}.ActiveEffect.testCourierLucky`, amount: 1 }],
    },
  };
  const serviceId = await catalogRecord(gm, { ...draft, categoryIds: [extraId] });
  const archivedId = await catalogRecord(gm, { ...draft, categoryId: extraId, archived: true });
  return { serviceId, archivedId, extraId, categoryId };
}

export async function seedVariations(gm, serviceId) {
  const names = ["Express", "After hours", "Scheduled", "Oversized parcel delivery window"];
  const variants = [];
  for (const [index, name] of names.entries()) {
    variants.push(
      await catalogRecord(gm, {
        kind: "variant",
        name,
        serviceId,
        terms: index === 1 ? { price: [], rewards: [] } : {},
      }),
    );
  }
  return variants;
}

export async function seedEffect(gm, actorId) {
  await gm.evaluate(async (entryId) => {
    await game.actors
      .get(entryId)
      .createEmbeddedDocuments(
        "ActiveEffect",
        [{ _id: "testCourierLucky", name: "Courier luck", img: "icons/svg/aura.svg" }],
        { keepId: true },
      );
  }, actorId);
}

export async function checkCardActions(card) {
  const header = card.locator("footer .invoices-card-actions");
  const start = header.getByRole("button", { name: "Start transaction" });
  const edit = header.getByRole("button", { name: "Edit", exact: true });
  const remove = header.getByRole("button", { name: "Delete", exact: true });
  for (const action of [start, edit, remove]) {
    await expect(action).toHaveCSS("width", "44px");
    await expect(action).toHaveCSS("height", "44px");
  }
  await expect(start.locator(".fa-right-left")).toHaveCount(1);
  await edit.focus();
  await edit.press("Tab");
  await expect(remove).toBeFocused();
  await expect(remove).toHaveCSS("outline-width", "2px");
  await remove.press("Tab");
  await expect(start).toBeFocused();
  const background = await edit.evaluate((button) => getComputedStyle(button).backgroundColor);
  await edit.hover();
  await expect(edit).not.toHaveCSS("background-color", background);
  await expect(card.page().locator("#tooltip")).toHaveText("Edit");
}
