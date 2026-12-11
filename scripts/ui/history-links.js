import { configuredCurrencyDefinitions } from "../invoices/currency-setting.js";
import { tenderKey } from "../invoices/tender-core.js";
import { openCard } from "./card-navigation.js";
import { currencyFields } from "./currency-form.js";
import { dialog, translate } from "./dialogs.js";

async function historyDocument(uuid) {
  const document = await foundry.utils.fromUuid(uuid).catch(() => null);
  const allowed = game.user.isGM || (document?.documentName === "Actor" && document.isOwner);
  return allowed && document?.sheet && document.visible !== false ? document : null;
}

export async function tenderDocument(uuid) {
  const doc = await foundry.utils.fromUuid(uuid).catch(() => null);
  if (!["Item", "ActiveEffect"].includes(doc?.documentName) || !doc.sheet || doc.visible === false)
    return null;
  return game.user.isGM || doc.testUserPermission(game.user, "OBSERVER") ? doc : null;
}

function unavailable(button) {
  if (button.hasAttribute("data-tender-opener")) {
    button.remove();
    return;
  }
  const label = button.firstElementChild;
  if (!label?.matches(".invoices-history-entity")) {
    button.replaceWith(...button.childNodes);
    return;
  }
  const focused = document.activeElement === button;
  button.replaceWith(label);
  if (focused) {
    label.tabIndex = -1;
    label.focus();
  }
}

export async function validateHistoryLinks(root) {
  const documents = new Map();
  await Promise.all(
    Array.from(
      root.querySelectorAll('[data-history-link^="uuid:"]:not([data-tender-reference])'),
      async (button) => {
        const uuid = button.dataset.historyLink.slice(5);
        if (!documents.has(uuid)) documents.set(uuid, historyDocument(uuid));
        const doc = await documents.get(uuid);
        if (!doc) unavailable(button);
        else if (doc.img && button.querySelector("img")?.src.includes("icons/svg/item-bag.svg"))
          button.querySelector("img").src = doc.img;
      },
    ),
  );
}

async function showCurrency(key, button) {
  const currency = configuredCurrencyDefinitions().find((row) => tenderKey(row) === key);
  if (!currency) return unavailable(button);
  const values = currencyFields(currency);
  const rows = [{ name: translate("CurrencyStorageValue"), value: values.storage }];
  if (values.quantityPath)
    rows.push({ name: translate("QuantityPath"), value: values.quantityPath });
  return referenceDialog("CurrencyPane", values.label, rows, button);
}

async function showSeries(seriesId, button, actions) {
  if (actions.openSchedule)
    return actions.openSchedule(
      seriesId,
      button.closest("[data-pane-key]")?.dataset.paneKey,
      Number(button.dataset.historyVersion),
    );
  const series = (await actions.series()).find((row) => row.id === seriesId);
  if (!series) return unavailable(button);
  const rows = [
    {
      name: translate("InvoiceInterval"),
      value: translate("InvoiceRepeat", { days: series.days }),
    },
  ];
  return referenceDialog("InvoiceSeries", series.name, rows, button);
}

function referenceDialog(heading, label, rows, button) {
  return dialog(
    "history-reference",
    translate(heading),
    { label, rows },
    [{ action: "close", label: translate("Close") }],
    { close: () => button.focus() },
  );
}

export async function followHistoryLink(button, actions) {
  const key = button.dataset.historyLink;
  const tender = button.hasAttribute("data-tender-reference") && key.startsWith("uuid:");
  if (!game.user.isGM && !tender && !key.startsWith("uuid:Actor.")) return;
  if (key.startsWith("series:")) return showSeries(key.slice(7), button, actions);
  if (key.startsWith("currency:")) return showCurrency(key.slice(9), button);
  if (key.startsWith("catalog:")) {
    const entryId = key.slice(8);
    const card = actions.catalog?.card(entryId);
    const revision = Number(button.dataset.historyVersion);
    const focus = Number.isSafeInteger(revision) && revision > 0 ? { revision } : undefined;
    if (!card?.available()) return unavailable(button);
    if (button.closest(".invoices-stage")) return openCard(button, card, focus);
    const ledger = await actions.manager();
    const panel = ledger.element.querySelector(
      "[data-manager-panel]:not([hidden]) [data-manager-content]",
    );
    if (panel) return openCard(panel, card, focus);
  }
  const target = await (tender ? tenderDocument : historyDocument)(key.slice(5));
  if (!target) return unavailable(button);
  const sheet = target.sheet;
  sheet.addEventListener?.("close", () => button.focus(), { once: true });
  return sheet.render({ force: true });
}
