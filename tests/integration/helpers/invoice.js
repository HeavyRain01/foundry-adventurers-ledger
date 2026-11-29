import { expect } from "@playwright/test";

export async function seedActor(gm, { shared = false } = {}) {
  return gm.evaluate(async (hasSharedOwnership) => {
    const payer = game.users.find((user) => user.name === "Payer");
    const bystander = game.users.find((user) => user.name === "Bystander");
    const ownership = { [payer.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER };
    if (hasSharedOwnership) ownership[bystander.id] = CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER;
    const actor = await foundry.documents.Actor.create({
      name: "Cora",
      type: "character",
      ownership,
      system: { currency: { gp: 20 } },
    });
    return { actorId: actor.id, payerId: payer.id, bystanderId: bystander.id };
  }, shared);
}

export async function openSettings(page) {
  const actions = page.locator("[data-invoice-actions]");
  if (!(await actions.isVisible())) {
    await page.locator('#sidebar-tabs [data-tab="settings"]').click();
  }
  await expect(actions).toBeVisible();
}

export function incoming(page) {
  return page.getByRole("dialog", { name: "Incoming transaction" });
}

export async function compose(gm, { actorId, payerId, shared, description, amount }) {
  await openSettings(gm);
  await gm.getByRole("button", { name: "Send a transaction" }).click();
  const composer = gm.getByRole("dialog", { name: "Send a transaction" });
  await composer.getByRole("combobox", { name: "Actor" }).selectOption(actorId);
  const recipient = composer.getByRole("combobox", { name: "Recipient" });
  await expect(recipient).toHaveValue(shared ? "" : payerId);
  if (shared) await recipient.selectOption(payerId);
  await composer.getByLabel("Description").fill(description);
  await composer.getByLabel(/Amount/).fill(String(amount));
  return composer;
}

export async function history(page) {
  await openSettings(page);
  await page.getByRole("button", { name: /^(Transaction history|My history)$/ }).click();
  const dialog = page.getByRole("dialog", { name: /^(Transaction history|My history)$/ });
  await expect(dialog).toBeVisible();
  return dialog;
}

export async function saved(gm, actorId, description) {
  return gm.evaluate(
    async ({ actorId, description }) => {
      const invoices = await game.modules.get("adventurers-ledger").api.listInvoices();
      const invoice = invoices.find((record) => record.snapshot.description === description);
      return {
        id: invoice?.id ?? null,
        status: invoice?.status ?? null,
        balance: game.actors.get(actorId).system.currency.gp,
      };
    },
    { actorId, description },
  );
}

export async function issue(gm, seed, description, amount) {
  const composer = await compose(gm, { ...seed, description, amount });
  await composer.getByRole("button", { name: "Send", exact: true }).click();
  await expect(composer).toBeHidden();
}
