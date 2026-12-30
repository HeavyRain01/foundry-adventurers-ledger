import { historyDocument, tenderDocument } from "../../infrastructure/foundry/history-documents.js";
import { HISTORY_LINK } from "./history-reference-core.js";
import { configuredCurrencyDefinitions } from "../../infrastructure/foundry/currency-setting.js";
import { tenderKey } from "../../domains/currencies/tenders/tender-core.js";
import { openCard } from "../workspace/card-navigation.js";
import { currencyFields } from "../../domains/currencies/tenders/definitions-core.js";
import { dialog } from "../blocks/dialog/dialogs.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";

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
      root.querySelectorAll(
        '[data-history-link^="' + HISTORY_LINK.DOCUMENT + '"]:not([data-tender-reference])',
      ),
      async (button) => {
        const uuid = button.dataset.historyLink.slice(HISTORY_LINK.DOCUMENT.length);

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

async function showCatalog(key, button, actions) {
  const entryId = key.slice(HISTORY_LINK.CATALOG.length);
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

export async function followHistoryLink(button, actions) {
  const key = button.dataset.historyLink;
  const tender =
    button.hasAttribute("data-tender-reference") && key.startsWith(HISTORY_LINK.DOCUMENT);

  if (!game.user.isGM && !tender && !key.startsWith(HISTORY_LINK.DOCUMENT + "Actor.")) return;
  if (key.startsWith(HISTORY_LINK.SERIES))
    return showSeries(key.slice(HISTORY_LINK.SERIES.length), button, actions);
  if (key.startsWith(HISTORY_LINK.CURRENCY))
    return showCurrency(key.slice(HISTORY_LINK.CURRENCY.length), button);
  if (key.startsWith(HISTORY_LINK.CATALOG)) return showCatalog(key, button, actions);

  const target = await (tender ? tenderDocument : historyDocument)(
    key.slice(HISTORY_LINK.DOCUMENT.length),
  );

  if (!target) return unavailable(button);

  const sheet = target.sheet;

  sheet.addEventListener?.("close", () => button.focus(), { once: true });

  return sheet.render({ force: true });
}
