import { PLAYER_ALERT } from "../../domains/notifications/notification-options-core.js";
import { MODULE_ID } from "../../core/identity.js";
import { listboxCommand } from "../../input/native-controls.js";
import { observe } from "../../infrastructure/foundry/client-messages.js";
import { reviewOpener } from "./composer-controls.js";
import { renderDialogContent } from "../templates/dom.js";

export function withAlert(form, quote) {
  const host = form.closest("[data-transaction]");
  const mode = host.querySelector("[data-player-alert] input:checked")?.value;

  if (mode !== PLAYER_ALERT.OPEN) return quote;

  return {
    ...quote,
    details: { ...quote.details, playerAlert: mode },
    snapshot: { ...quote.snapshot, playerAlert: mode },
  };
}

export function bindPage(page, buttons, app) {
  for (const { action, callback } of buttons) {
    const button = page.querySelector('[data-action="' + action + '"]');

    button.onclick = (event) => observe(callback(event, button, app));
  }
  page.onkeydown = (event) => {
    if (listboxCommand(event) !== "close" || event.defaultPrevented || page.inert) return;
    event.preventDefault();
    event.stopPropagation();
    app.close();
  };
}

export async function reviewPage(form, context, buttons, render) {
  const transaction = form.closest("[data-transaction]");
  const draft = transaction.querySelector("[data-compose-mode]");
  // A Service preview can temporarily disable the launcher and clear focus.
  const step = transaction.dataset.guidedStep;
  const opener = step
    ? transaction.querySelector(step === "delivery" ? "[data-guide-next]" : "[data-guide-review]")
    : reviewOpener(form);
  const page = await renderDialogContent("transaction-review", { ...context, buttons });

  if (!draft.isConnected) return;
  prepareReview(page, transaction, context);

  const closed = Promise.withResolvers();
  const close = presentPage(transaction, draft, page, opener, closed);
  const app = { element: page, close, setPosition() {} };

  bindPage(page, buttons, app);
  page.querySelector("h2").focus();
  render(app);

  return closed.promise;
}

function presentPage(transaction, draft, page, opener, closed) {
  const panel = transaction.closest("[data-manager-panel]");
  const scroll = panel?.scrollTop;
  const alert = transaction.hasAttribute("data-guided-step")
    ? null
    : draft.querySelector("[data-player-alert]");
  const heading = draft.querySelector(".invoices-transaction__heading");
  const progress = draft.querySelector("[data-progress]");
  const close = () => {
    if (!page.parentElement) return;
    page.remove();
    if (heading) draft.prepend(heading, progress);
    draft.hidden = false;
    if (alert) draft.querySelector("[data-alert-slot]").append(alert);
    transaction.dispatchEvent(new Event("invoicesReviewChanged"));
    if (panel) panel.scrollTop = scroll;
    opener?.focus({ preventScroll: true });
    closed.resolve();
  };

  if (alert) page.querySelector("[data-review-alert]").append(alert);
  if (heading) draft.before(heading, progress);
  draft.hidden = true;
  transaction.append(page);
  transaction.dispatchEvent(new Event("invoicesReviewChanged"));
  if (panel) panel.scrollTop = 0;

  return close;
}

export function termsSource(host, initialMode, alertMode) {
  const source = host.querySelector("[data-transaction-source]");
  const name = MODULE_ID + "-terms-" + foundry.utils.randomID();
  const alert = host.querySelector("[data-player-alert]");

  host.querySelector("[data-alert-slot]").append(alert);
  for (const radio of alert.querySelectorAll("input")) {
    radio.name = name + "-alert";
    radio.checked = radio.value === (alertMode ?? PLAYER_ALERT.NOTIFY);
  }
  for (const radio of source.querySelectorAll("input")) {
    radio.name = name;
    radio.checked = radio.value === initialMode;
  }

  return source;
}

function prepareReview(page, transaction, context) {
  for (const radio of page.querySelectorAll(".invoices-preview-recipient input"))
    radio.name = transaction.querySelector("[data-player-alert] input").name + "-preview";
  page.classList.add("invoices-review-page", "invoices-review-actions");
  if (context.shared) page.classList.add("invoices-shared");
  if (transaction.hasAttribute("data-guided-step")) {
    // Match keyboard order to the Guided layout. Review the invoice before sending.
    const actions = page.querySelector(".form-footer");

    actions.classList.add("invoices-compose-navigation");
    page.querySelector("[data-review-alert]").remove();
    page.append(actions);
  }
}
