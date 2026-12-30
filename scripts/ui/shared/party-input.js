import { SharedAction } from "../../domains/transactions/shared/shared-options-core.js";
import {
  sliderAmount,
  supportedShare,
} from "../../domains/currencies/conversion/coin-pieces-core.js";
import { adjustFields, readCoins } from "../currencies/converted-amount.js";
import { rememberColumns } from "./party-focus.js";
import { wallet } from "./party-management.js";
import { amountUnits } from "../../core/amount.js";
import { previewSplit } from "../../domains/transactions/shared/split/party-split-core.js";
import { sharedLines } from "../../domains/transactions/shared/terms/shared-quote-core.js";
import { sharedContext } from "./shared-context.js";
import { bindInvoiceSources } from "../individual/invoice-sources.js";
import { observe, translate } from "../../infrastructure/foundry/client-messages.js";
import { renderDialogContent } from "../templates/dom.js";

function changeSet(input, record) {
  const control = input.closest("[data-share-coin]");
  const index = Number(control.dataset.shareCoin);
  const term = sharedLines(record)[index];
  const field = control.querySelector("[data-share-amount]");
  const mixed = control.querySelector("[data-coin-part]");
  const amount =
    mixed && input !== control.querySelector("[data-share-slider]")
      ? readCoins(control, record.snapshot.exchange, term)
      : sliderAmount(term, input.valueAsNumber);

  if (!mixed && field !== input) field.value = input.value;

  const valid =
    amountUnits(amount, term.precision) !== null &&
    amount <= term.amount &&
    supportedShare(term, amount);

  input.setAttribute("aria-invalid", String(!valid));

  return valid ? [{ index, amount }] : null;
}

export function progress(slider) {
  const max = Number(slider.max);

  slider.style.setProperty("--progress", (max ? (100 * slider.valueAsNumber) / max : 0) + "%");
}

function displayPreview(editor, input) {
  const control = input.closest("[data-share-coin]");
  const slider = control.querySelector("[data-share-slider]");
  const coin = editor.coins.find((line) => line.index === Number(slider.dataset.shareSlider));

  if (coin.parts) adjustFields(control, coin, input);
  if (input !== slider) slider.value = coin.slider.value;
  progress(slider);
  slider.setAttribute(
    "aria-valuetext",
    (coin.slider.description ?? coin.value + " " + coin.label) + " · " + coin.slider.percent,
  );
  control.querySelector("[data-party-percent]").value = coin.slider.percent;
  control.querySelector("[data-share-amount]").setAttribute("aria-invalid", String(coin.short));
  control.querySelector("[data-balance]").textContent =
    coin.hint + (coin.short ? " · " + coin.shortage : "");
}

async function updateTable(entry, display, token) {
  const content = await renderDialogContent("party-allocation", display);

  if (entry.preview !== token || display.split.revision !== entry.record.revision) return;

  const wallets = entry.root.querySelector("[data-party-wallets]");

  if (wallets) {
    const rows = await Promise.all(
      display.split.wallets.map((wallet) => renderDialogContent("wallet-payment", wallet)),
    );

    if (entry.preview !== token) return;
    wallets.replaceChildren(...rows.flatMap((row) => [...row.children]));
  }

  const tip = entry.root.querySelector("[data-party-tip]");
  const summary =
    display.split.paymentTip &&
    (await renderDialogContent("payment-tip", display.split.paymentTip));

  if (entry.preview !== token || display.split.revision !== entry.record.revision) return;
  tip?.replaceChildren(...(summary?.children ?? []));

  const table = entry.root.querySelector("[data-party-allocation]");
  const restore = rememberColumns(table);

  table.replaceChildren(...content.children);
  restore(table);
  bindInvoiceSources(table, entry.view.actingFor ?? game.user.id);
}

export function preview(entry, input) {
  if (input.disabled || (entry.record.autoBalance && !game.user.isGM)) return;

  const row = input.closest("[data-share-owner]");

  if (
    (entry.pending && entry.pending.type !== SharedAction.ADJUST) ||
    (entry.preview && entry.preview.actorId !== row.dataset.shareOwner)
  ) {
    input.value = input.defaultValue;

    return;
  }

  const actorId = row.dataset.shareOwner;
  const changes = changeSet(input, entry.record);
  const next =
    changes && previewSplit(entry.record, actorId, changes, game.user.isGM ? wallet : undefined);
  const token = (entry.preview = {
    input,
    actorId,
    changes,
    valid: false,
    changed: !!next || entry.pending?.type === SharedAction.ADJUST,
  });

  previewFeedback(entry, token, row, next);
}

function markCurrentStep(entry, attention) {
  const host = entry.view.preview ? entry.app.element : entry.root;
  const tab = host.querySelector(".invoices-invoice-steps [aria-current]");

  if (!tab) return;
  tab.toggleAttribute("data-incomplete", !!attention);
  tab.querySelector("b").textContent = attention ? "!" : tab.dataset.number;
  for (const attr of ["title", "aria-description"]) {
    if (attention) tab.setAttribute(attr, attention);
    else tab.removeAttribute(attr);
  }
}

function previewFeedback(entry, token, row, next) {
  const { actorId, input, changes } = token;

  entry.root.querySelector("[data-shared-error]").hidden = true;

  const feedback = entry.root.querySelector("[data-party-feedback]");
  const message = feedback.querySelector("[data-party-message]");
  const nextButton = entry.root.querySelector("footer .invoices-primary");

  if (nextButton) nextButton.disabled = true;
  if (!changes) {
    feedback.setAttribute("data-issue", "");
    message.textContent = translate("Split.Invalid");
    markCurrentStep(entry, message.textContent);

    return;
  }

  const display = sharedContext(next || entry.record, game.user, entry.view);
  const editor = display.split.selected.editors.find((actor) => actor.actorId === actorId);

  displayPreview(editor, input);
  token.valid = !editor.coins.some(
    (coin) => coin.short && changes.some((change) => change.index === coin.index),
  );
  if (nextButton && !next)
    nextButton.disabled =
      !token.valid || (display.split.next ? !!display.split.selected.issue : display.split.blocked);
  markCurrentStep(entry, display.split.attention);
  feedback.toggleAttribute("data-issue", !!display.split.attention);
  message.textContent = display.split.feedback;
  if (!token.changed && token.valid) entry.preview = null;
  observe(updateTable(entry, display, entry.preview));
}
