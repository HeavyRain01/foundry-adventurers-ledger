import { MODULE_ID } from "../core/identity.js";
import {
  chargeProgress,
  planContribution,
  supportsContributions,
} from "../invoices/contribution-core.js";
import { paymentState } from "../invoices/foundry-payment.js";
import { priceLines } from "../invoices/tender-core.js";
import { resourceBalance } from "../invoices/payment-core.js";
import { dialog, reportError, translate } from "./dialogs.js";
import { quantityText, quoteDisplay } from "./quote-display.js";

export const STATUS_KEYS = Object.freeze({
  pending: "Pending",
  partial: "PartiallyPaid",
  paid: "Paid",
  denied: "Denied",
  processing: "Processing",
  ineligible: "Ineligible",
  invalidCurrency: "InvalidCurrency",
  invalidContribution: "InvalidContribution",
  invalidReward: "InvalidReward",
  insufficient: "Insufficient",
});

export function statusText(status) {
  return translate(STATUS_KEYS[status] ?? "UnknownStatus");
}

function reviewSteps(invoice) {
  if (!game.user.isGM || invoice.status !== "processing") return [];
  const actor = game.actors.get(invoice.snapshot.actorId);
  const current = actor ? paymentState(actor) : null;
  return (invoice.payment?.steps ?? []).map((step, index) => ({
    ...step,
    current: (current && resourceBalance(step, current)) ?? translate("Unavailable"),
    writeStatus: translate(index < invoice.payment.confirmed ? "Confirmed" : "Unconfirmed"),
  }));
}

export function displayInvoice(invoice, canRespond) {
  const tracksContributions = supportsContributions(invoice.snapshot);
  const progress = tracksContributions ? chargeProgress(invoice) : [];
  const hasContributions = Boolean(invoice.contributions?.length);
  const needsReview = game.user.isGM && invoice.status === "processing";
  const responsive = canRespond(invoice);
  return {
    ...invoice.snapshot,
    ...quoteDisplay(invoice.snapshot),
    id: invoice.id,
    statusId: invoice.status,
    status: statusText(invoice.status),
    needsReview,
    hasContributions,
    paidText: hasContributions && progressText(progress, ({ paid }) => paid),
    remainingText: hasContributions && progressText(progress, ({ remaining }) => remaining),
    attemptText:
      needsReview &&
      invoice.payment?.amounts &&
      progressText(progress, ({ index }) => invoice.payment.amounts[index]),
    selectable: tracksContributions && responsive,
    selectableLines: progress.filter(({ remaining }) => remaining > 0),
    steps: reviewSteps(invoice),
    canRespond: responsive,
  };
}

function progressText(progress, amountFor) {
  return quantityText(
    progress.flatMap((row) => {
      const amount = amountFor(row);
      return amount ? [{ ...row.line, amount }] : [];
    }),
  );
}

function selectedAmounts(form, invoice) {
  return chargeProgress(invoice).map(({ index, remaining }) =>
    remaining ? form.elements.namedItem(`contribution-${index}`)?.valueAsNumber : 0,
  );
}

function responseButtons(invoice, respond, selectable, hasPrice) {
  let submitting = false;
  const choice = (action, label, decision = action) => ({
    action,
    label: translate(label),
    default: selectable ? action === "contribute" : action === "accept",
    callback: async (event, button, application) => {
      if (submitting) return;
      const amounts = action === "contribute" ? selectedAmounts(button.form, invoice) : undefined;
      if (amounts && !planContribution(invoice, amounts)) {
        button.form.querySelector("[data-contribution-picker]").open = true;
        ui.notifications.warn(translate("InvalidContribution"));
        return;
      }
      submitting = true;
      try {
        if (await respond(invoice, decision, amounts)) await application.close();
      } catch (error) {
        reportError(error);
      } finally {
        submitting = false;
      }
    },
  });
  return [
    choice("accept", hasPrice ? "PayFullBalance" : "Accept"),
    ...(selectable ? [choice("contribute", "PaySelected", "accept")] : []),
    choice("deny", "Decline"),
  ];
}

export function openInvoice(invoice, respond, close, render) {
  const display = displayInvoice(invoice, () => true);
  return dialog(
    "invoice",
    translate("Incoming"),
    {
      ...display,
      confirmed: display.paidText || translate("NoConfirmedPayment"),
      remaining: display.remainingText || display.priceText,
      retry: invoice.status !== "pending",
    },
    responseButtons(
      invoice,
      respond,
      display.selectable,
      Boolean(priceLines(invoice.snapshot).length),
    ),
    {
      id: `${MODULE_ID}-invoice-${invoice.id}`,
      classes: ["invoices-dialog", "invoices-editor-dialog", "invoices-player-invoice"],
      position: { width: 570 },
      form: { closeOnSubmit: false },
      close,
      render,
    },
  );
}
