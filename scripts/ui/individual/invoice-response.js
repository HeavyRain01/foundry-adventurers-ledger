import { bindComment, clearCommentError, responseComment } from "./response-comment.js";
import { RESPONSE_DECISION } from "../../domains/transactions/invoices/invoice-options-core.js";
import { sendWithGrant } from "./reward-reveal.js";
import { combineAmounts } from "../../core/amount.js";
import { selection, syncMaximum, paymentSummary, installmentTerms } from "./installment.js";
import { bindPaymentActions, setPaymentActions } from "./payment-actions.js";
import { planContribution } from "../../domains/transactions/settlement/contribution-core.js";
import { canPay } from "../../domains/currencies/wallets/wallet-core.js";
import {
  bindWallet,
  refreshWallet,
  walletPayment,
  tenderIntents,
} from "../currencies/wallet-payment.js";
import { observe, translate } from "../../infrastructure/foundry/client-messages.js";
import { bindRecipientMedia, recipientBalances } from "./recipient-invoice.js";

const CONFIRM_DECLINE = "confirmed";
const CONTRIBUTE = "contribute";

function syncLine(root, row) {
  const marker = root.querySelector(`[data-charge-index="${row.index}"]`);

  marker.className = `invoices-charge-indicator invoices-charge-indicator--${row.state}`;
  marker.querySelector("[data-charge-ratio]").textContent = `${row.remaining}/${row.balance}`;
  marker.querySelector("[data-charge-status]").textContent = row.status;
}

function updateFields(root, invoice, charges) {
  const terms = installmentTerms(invoice);

  for (const row of charges) {
    const marker = root.querySelector('[data-charge-index="' + row.index + '"]');

    if (marker) syncLine(root, row);

    const target = terms.find((term) => term.line === row.line);

    if (target) syncMaximum(root, { ...row, index: target.index });
  }
}

function inventoryControls(root, invoice) {
  const { charges, affordable, state } = recipientBalances(invoice);
  const picker = root.querySelector("[data-contribution-picker]");

  updateFields(root, invoice, charges);

  const planned = picker && planContribution(invoice, selection(root, invoice));
  const canContribute =
    planned &&
    state &&
    !picker.querySelector("input:invalid") &&
    canPay(state, planned.lines, invoice.snapshot.exchange);

  if (invoice.snapshot.exchange || invoice.snapshot.currencyPolicy) {
    const lines =
      picker && !picker.hidden ? (planned?.lines ?? []) : planContribution(invoice).lines;

    refreshWallet(root, walletPayment(invoice.snapshot, lines, state));
  }

  const confirming = !root.querySelector("[data-decline-confirm]").hidden;
  const busy = root.dataset.invoiceBusy === "true" || confirming;

  setPaymentActions(root, { busy, affordable, canContribute, choosing: picker && !picker.hidden });
  root.querySelector("[data-recheck]").hidden = !charges.some((row) => row.state === "unknown");
  showAvailability(root, invoice, charges, affordable);
  if (picker && !picker.hidden && canContribute) paymentSummary(root, invoice, planned);
  else if (picker && !picker.hidden && invoice.snapshot.exchange)
    root.querySelector("[data-payment-feedback]").textContent = planned
      ? (walletPayment(invoice.snapshot, planned.lines, state)?.error ??
        translate("InvalidContribution"))
      : translate("InvalidContribution");

  return { affordable, canContribute };
}

export function bindInvoiceResponse(app, invoice, submit) {
  const root = app.element;

  bindRecipientMedia(root, invoice);
  if (!root.querySelector(".invoices-invoice-response")) return;
  bindComment(root);
  bindWallet(root);

  const update = () => !root.dataset.grant && inventoryControls(root, invoice);
  const panel = root.querySelector("[data-decline-confirm]");
  const picker = root.querySelector("[data-contribution-picker]");

  bindPaymentActions(app, submit, update);
  picker?.addEventListener("input", update);
  root.querySelector("[data-recheck]").addEventListener("click", update);
  panel.querySelector("[data-keep]").addEventListener("click", () => {
    panel.hidden = true;
    clearCommentError(root);
    update();
    root.querySelector('[data-action="deny"]').focus();
  });
  panel
    .querySelector("[data-confirm]")
    .addEventListener("click", () => observe(submit(CONFIRM_DECLINE, app)));
  watchInventory(app, invoice, update);
  update();
}

function showAvailability(root, invoice, charges, affordable) {
  const feedback = root.querySelector("[data-payment-feedback]");

  if (!charges.length) return;
  if (charges.some((row) => row.state === "unknown")) {
    feedback.textContent = translate("InvoiceUnknownInventory");

    return;
  }

  const blocked = charges.find((row) => row.blocked);

  if (blocked) {
    feedback.textContent = blocked.status;

    return;
  }

  const short = charges
    .filter((row) => row.state === "short")
    .map((row) =>
      translate("InvoiceMissing", {
        amount: combineAmounts(row.remaining, row.maximum, row.line.precision, true),
        label: row.line.label,
      }),
    );

  feedback.textContent = short.length
    ? short.join(" ")
    : translate(affordable ? "InvoiceAffordable" : "InvoiceUpdated", {
        actor: invoice.snapshot.actorName,
      });
}

function watchInventory(app, invoice, update) {
  const hooks = ["updateActor", "createItem", "updateItem", "deleteItem"].map((name) => [
    name,
    Hooks.on(name, (doc) => {
      if ((doc.parent?.id ?? doc.id) === invoice.snapshot.actorId) update();
    }),
  ]);

  app.addEventListener(
    "close",
    () => hooks.forEach(([name, listener]) => Hooks.off(name, listener)),
    {
      once: true,
    },
  );
}

function readyToSubmit(action, root, invoice) {
  const { affordable, canContribute } = inventoryControls(root, invoice);

  if (action === RESPONSE_DECISION.DENY && invoice.contributions?.length) {
    showConfirmation(root, invoice);

    return false;
  }
  if (
    (action === RESPONSE_DECISION.ACCEPT && !affordable) ||
    (action === CONTRIBUTE && !canContribute)
  ) {
    root.querySelector("[data-payment-feedback]").textContent = translate("InvoiceUpdated");
    root.querySelector("input:invalid")?.focus();

    return false;
  }

  return true;
}

export function invoiceSubmission(invoice, respond) {
  return async (action, app) => {
    const root = app.element;

    if (root.dataset.invoiceBusy === "true" || root.dataset.grant) return;
    if (!root.querySelector("[data-decline-confirm]").hidden && action !== CONFIRM_DECLINE) return;
    if (!readyToSubmit(action, root, invoice)) return;

    const decision = [RESPONSE_DECISION.DENY, CONFIRM_DECLINE].includes(action)
      ? RESPONSE_DECISION.DENY
      : RESPONSE_DECISION.ACCEPT;
    const comment = responseComment(root, decision === RESPONSE_DECISION.DENY);

    if (comment === null) return;
    root.dataset.invoiceBusy = "true";
    inventoryControls(root, invoice);
    try {
      const amounts = action === CONTRIBUTE ? selection(root, invoice) : undefined;

      await sendWithGrant(
        app,
        respond,
        invoice,
        decision,
        amounts,
        comment,
        tenderIntents(root)[""],
      );
    } finally {
      root.dataset.invoiceBusy = "false";
      if (app.rendered && !root.dataset.grant) inventoryControls(root, invoice);
    }
  };
}

function showConfirmation(root, invoice) {
  const panel = root.querySelector("[data-decline-confirm]");

  panel.hidden = false;
  inventoryControls(root, invoice);
  panel.querySelector("[data-keep]").focus();
}
