import { MODULE_ID } from "../core/identity.js";
import { listboxCommand } from "../input/native-controls.js";
import { observe } from "./dialogs.js";
import { reviewOpener } from "./composer-controls.js";
import { renderDialogContent } from "./templates/dom.js";

export function withAlert(form, quote) {
  const host = form.closest("[data-transaction]");
  const mode = host.querySelector("[data-player-alert] input:checked")?.value;
  if (mode !== "open") return quote;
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
  const opener = reviewOpener(form);
  const page = await renderDialogContent("transaction-review", { ...context, buttons });
  if (!draft.isConnected) return;
  prepareReview(page, transaction, context);
  const closed = Promise.withResolvers();
  const panel = transaction.closest("[data-manager-panel]");
  const scroll = panel?.scrollTop;
  const alert = draft.querySelector("[data-player-alert]");
  const close = () => {
    if (!page.parentElement) return;
    page.remove();
    draft.hidden = false;
    if (alert) draft.querySelector("[data-alert-slot]").append(alert);
    if (panel) panel.scrollTop = scroll;
    opener?.focus({ preventScroll: true });
    closed.resolve();
  };
  if (alert) page.querySelector("[data-review-alert]").append(alert);
  draft.hidden = true;
  transaction.append(page);
  if (panel) panel.scrollTop = 0;
  const app = { element: page, close, setPosition() {} };
  bindPage(page, buttons, app);
  page.querySelector("h2").focus();
  render(app);
  return closed.promise;
}

export function termsSource(host, initialMode, alertMode) {
  const source = host.querySelector("[data-transaction-source]");
  const name = MODULE_ID + "-terms-" + foundry.utils.randomID();
  const alert = host.querySelector("[data-player-alert]");
  host.querySelector("[data-alert-slot]").append(alert);
  for (const radio of alert.querySelectorAll("input")) {
    radio.name = name + "-alert";
    radio.checked = radio.value === (alertMode ?? "notify");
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
}
