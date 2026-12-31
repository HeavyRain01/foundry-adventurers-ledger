import { setCustomDescription } from "./quote-description.js";

export { setCustomDescription };

import { expect, gameReady } from "./world.js";
import { closeLedger, ledgerDialog, openManager } from "./manager.js";
import { chooseRecipient } from "./recipients.js";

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

export function incoming(page) {
  return page.locator('[data-manager-panel="pending"]:visible .invoices-player-invoice');
}

export async function compose(gm, { actorId, payerId, description, amount }) {
  const composer = await openOneOff(gm);

  await chooseRecipient(composer, actorId, payerId);
  await composer.locator("[name=title]").fill(description?.slice(0, 100) || "Custom transaction");
  await setCustomDescription(composer, description);
  if (amount !== undefined)
    await composer.locator("[data-catalog-prices] [data-currency-label=gp]").fill(String(amount));

  return composer;
}

export async function openOneOff(gm) {
  const ledger = await openManager(gm);

  await ledger.getByRole("button", { name: "Compose", exact: true }).click();

  const oneOff = ledger.locator("[data-one-off-composer]");

  await ledger.getByRole("radio", { name: "Custom quote", exact: true }).check();

  return oneOff;
}

export async function history(page) {
  if (await ledgerDialog(page).isVisible()) await closeLedger(page);

  const ledger = await openManager(page);
  const navigation = ledger.locator(
    '[data-pane-controls]:visible [data-pane-destination][value="history"]',
  );

  if (await navigation.count()) await navigation.first().press("Enter");

  const panel = ledger.locator('[data-manager-panel="history"]');

  // The pane is visible during loading, before its controls can receive focus.
  await expect(panel.locator("[data-history-filters]")).toBeVisible();

  return panel;
}

export async function historyRecord(page, title, { realTime = false } = {}) {
  const panel = await history(page);

  if (realTime) await panel.getByLabel("Sort by").selectOption({ label: "Real time" });

  const cards = panel.locator(".invoices-history-record-card__title");

  await (title ? cards.filter({ hasText: title }) : cards.first()).click();

  const recipient = panel.locator("[data-history-recipient]").first();

  if (await recipient.count()) await recipient.click();

  return panel.locator(".invoices-history-record");
}

export async function saved(gm, actorId, description) {
  return gm.evaluate(
    async ({ actorId, description }) => {
      const invoices = await game.modules.get("adventurers-ledger").api.listInvoices();
      const invoice = invoices.find(({ snapshot }) => {
        if (snapshot.descriptionFormat !== "html") return snapshot.description === description;

        const document = new DOMParser().parseFromString(snapshot.description, "text/html");

        return document.body.textContent === description;
      });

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
  await sendOneOff(await compose(gm, { ...seed, description, amount }));
}

export async function sendOneOff(composer) {
  const review = composer.page().locator(".invoices-review-page:visible");

  if (!(await review.isVisible()))
    await composer.getByRole("button", { name: "Review transaction" }).click();
  await review.locator("[data-player-alert] input[value=open]").check();
  await review.getByRole("button", { name: "Send to 1 recipient" }).click();
  await expect(composer.locator("[data-description-saved]")).toHaveText("--no description--");
  await closeLedger(composer.page());
}

export async function useOriginalCoins(gm) {
  await gm.locator("[data-quote-policy]").click();

  const menu = gm.locator("dialog.invoices-quote-conversion-menu");

  await menu.locator("input[value=off]").check();
  await menu.locator("[data-apply]").click();
}

export async function issueOriginalCoins(gm, seed, description, amount) {
  const composer = await compose(gm, { ...seed, description, amount });

  await useOriginalCoins(gm);
  await sendOneOff(composer);
}

export async function reopenInstallment(payer) {
  await payer.reload();
  await gameReady(payer);

  const ledger = await openManager(payer);

  await ledger.locator('[data-manager-panel="pending"] [data-history-open]').first().click();
}
