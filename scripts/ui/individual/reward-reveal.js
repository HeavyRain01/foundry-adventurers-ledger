import { RESPONSE_DECISION } from "../../domains/transactions/invoices/invoice-options-core.js";
import { planContribution } from "../../domains/transactions/settlement/contribution-core.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";
import { bindRecipientMedia } from "./recipient-invoice.js";
import { renderDialogContent } from "../templates/dom.js";

const REVEAL_DELAY_MS = 550;

export async function sendWithGrant(
  app,
  respond,
  invoice,
  decision,
  amounts,
  comment,
  tender,
  tip,
) {
  const waiting =
    decision === RESPONSE_DECISION.ACCEPT &&
    planContribution(invoice, amounts)?.final &&
    waitForGrant(app);
  let sent = false;

  try {
    sent = await respond(decision, amounts, comment, tender, tip);
    if (sent && !waiting) await app.close();
  } finally {
    if (!sent && waiting) waiting();
  }
}

function waitForGrant(app) {
  const root = app.element;
  const confirmation = root.querySelector("[data-grant-confirmation]");

  if (!confirmation) return;

  const close = confirmation.querySelector("button");
  const response = root.querySelector(".invoices-invoice-response");

  root.dataset.grant = "waiting";

  const condition = root.querySelector(".invoices-reward-reveal p");
  const hint = condition.textContent;

  if (root.querySelector(".invoices-invoice-charge-circles"))
    condition.textContent = translate("RevealOnGrant");
  response.hidden = true;
  confirmation.hidden = false;
  close.onclick = () => app.close();
  close.focus();
  app.setPosition({ height: "auto" });

  return () => {
    if (root.dataset.grant !== "waiting") return;
    delete root.dataset.grant;
    condition.textContent = hint;
    response.hidden = false;
    confirmation.hidden = true;
    app.setPosition({ height: "auto" });
  };
}

function opening(root) {
  root.dataset.grant = "opening";
  for (const label of root.querySelectorAll(".invoices-reward-seal strong"))
    label.textContent = translate("OpeningSeal");

  const status = root.querySelector("[data-grant-confirmation] [role=status]");

  status.textContent = translate("GrantConfirmed");
  root.querySelector(".invoices-reward-reveal p").textContent = status.textContent;

  return new Promise((resolve) => setTimeout(resolve, REVEAL_DELAY_MS));
}

function confirmCharges(root, next, invoice) {
  root.querySelector("[data-grant-close]").textContent = translate("GrantDone");

  const charges = root.querySelector(".invoices-invoice-charge-circles");
  const record = root.querySelector(".invoices-invoice-payment-record");

  record?.remove();

  const paid = next.querySelector(".invoices-invoice-charge-circles");

  if (charges && paid) {
    bindRecipientMedia(paid, invoice);
    charges.replaceWith(paid);
  }
}

export async function revealGrant(app, invoice, display) {
  const root = app.element;
  const next = await renderDialogContent("invoice", display);

  if (!app.rendered) return;
  confirmCharges(root, next, invoice);
  root.querySelector("[data-payment-tip]")?.remove();

  const wallet = root.querySelector("[data-wallet-slot]");

  if (wallet) {
    wallet.before(...next.querySelectorAll("[data-payment-tip]"));
    wallet.replaceWith(...next.querySelectorAll("[data-wallet-slot]"));
  }
  if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) await opening(root);
  if (!app.rendered) return;

  const panel = root.querySelector(".invoices-invoice-reward-circles");
  const granted = next.querySelector(".invoices-invoice-reward-circles");

  bindRecipientMedia(granted, invoice);
  panel.replaceWith(granted);
  root.dataset.grant = "granted";
  root.querySelector("[data-invoice-status]").textContent = display.status;

  const message = display.priceText
    ? translate("HistoryPaid") + " · " + display.priceText
    : translate("RewardAccepted");

  root.querySelector("[data-grant-confirmation] [role=status]").textContent = message;
  app.setPosition({ height: "auto" });
  granted.scrollIntoView({ block: "nearest" });
}
