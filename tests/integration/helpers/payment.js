import { expect } from "@playwright/test";
import { compose, incoming, sendOneOff } from "./invoice.js";

export async function mixedQuote(gm, seed, description, lines) {
  const composer = await compose(gm, { ...seed, description });
  const prices = composer.locator("[data-catalog-prices]");
  let items = 0;
  for (const [label, amount] of lines) {
    if (typeof label === "string") {
      const input = prices.locator('[data-currency-label="' + label + '"]');
      await input.fill(String(Number(await input.inputValue()) + amount));
    } else {
      await dropPriceItem(composer, label.uuid);
      await prices
        .locator(".invoices-transaction-item input[type=number]")
        .nth(items++)
        .fill(String(amount));
    }
  }
  return composer;
}

export async function dropPriceItem(composer, uuid) {
  await composer.locator("[data-item-drop]").evaluate(async (target, itemUuid) => {
    const item = await foundry.utils.fromUuid(itemUuid);
    const transfer = new DataTransfer();
    transfer.setData("text/plain", JSON.stringify(item.toDragData()));
    target.dispatchEvent(
      new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: transfer }),
    );
  }, uuid);
}

export async function sendQuote(composer) {
  await sendOneOff(composer);
}

export function invoicePopup(page, description) {
  return incoming(page).filter({ has: page.getByText(description, { exact: true }) });
}

export function remainingBalance(popup) {
  return popup.locator(".invoices-charge-indicator");
}

export async function paySelected(popup, selections) {
  const picker = popup.locator("[data-contribution-picker]");
  if ((await picker.getAttribute("open")) === null) await picker.locator("summary").click();
  for (const [label, amount] of selections)
    await picker.getByRole("spinbutton", { name: label }).fill(String(amount));
  await popup.getByRole("button", { name: "Pay selected amounts" }).click();
  await expect(popup).toBeHidden();
}

export function invoiceRecord(gm, description) {
  return gm.evaluate(async (text) => {
    const invoices = await game.modules.get("adventurers-ledger").api.listInvoices();
    return invoices.find((invoice) => invoice.snapshot.description === text) ?? null;
  }, description);
}

export async function seedDndItems(gm, actorId) {
  return gm.evaluate(async (targetId) => {
    const actor = game.actors.get(targetId);
    const source = await foundry.documents.Item.create({ name: "Guild Voucher", type: "loot" });
    const writ = await foundry.documents.Item.create({ name: "Writ", type: "feat" });
    await actor.update({ "system.currency.sp": 6, "system.details.xp.value": 50 });
    const vouchers = {
      name: "Guild Voucher",
      type: "loot",
      flags: { core: { sourceId: source.uuid } },
    };
    const [first, second] = await actor.createEmbeddedDocuments("Item", [
      { ...vouchers, system: { quantity: 2 } },
      { ...vouchers, system: { quantity: 3 } },
      { name: "Writ", type: "feat", flags: { core: { sourceId: writ.uuid } } },
    ]);
    return { first: first.id, second: second.id, source: source.uuid, writ: writ.uuid };
  }, actorId);
}

export function dndBalances(gm, actorId) {
  return gm.evaluate((targetId) => {
    const actor = game.actors.get(targetId);
    return {
      gp: actor.system.currency.gp,
      sp: actor.system.currency.sp,
      xp: actor.system.details.xp.value,
      vouchers: actor.items
        .filter((item) => item.name === "Guild Voucher")
        .reduce((total, item) => total + item.system.quantity, 0),
      writ: actor.items.some((item) => item.name === "Writ"),
    };
  }, actorId);
}
