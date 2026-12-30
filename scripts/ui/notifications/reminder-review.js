import { bindPage } from "../compose/review-page.js";
import { bindRecipientPreview, positionReview } from "../compose/transaction-review.js";
import { bindRecipientMedia } from "../individual/recipient-invoice.js";
import { renderDialogContent } from "../templates/dom.js";

const origins = new WeakMap();

export function rememberReminderOrigin(form, opener) {
  const panel = opener?.closest("[data-manager-panel]");

  if (panel) origins.set(form, panel);
}

function showPage(panel, form, opener, page) {
  const original = panel.querySelector("[data-manager-content]");
  const scroll = panel.scrollTop;
  const display = form.element.style.display;
  const restore = () => {
    if (!page.parentElement) return;
    observer.disconnect();
    form.removeEventListener("close", restore);
    page.remove();
    original.hidden = false;
    panel.scrollTop = scroll;
    if (!form.element?.isConnected) return;
    form.element.style.display = display;
    form.bringToFront();
    opener.focus();
  };
  const observer = new MutationObserver(() => {
    if (!panel.isConnected || panel.hidden) restore();
  });

  form.addEventListener("close", restore);
  observer.observe(panel, { attributes: true, attributeFilter: ["hidden"] });
  observer.observe(panel.closest(".application").parentElement, { childList: true });
  form.element.style.display = "none";
  original.hidden = true;
  panel.append(page);
  panel.scrollTop = 0;
  page.querySelector("h2").focus();

  return { element: page, close: restore, setPosition() {} };
}

export async function reminderReviewPage(form, opener, buttons, context) {
  const panel = origins.get(form);

  if (!panel?.isConnected || panel.hidden) return;

  const controls = buttons.map((button, index) => ({
    ...button,
    action: index ? "issue" : "back",
  }));
  const page = await renderDialogContent("transaction-review", {
    ...context,
    buttons: controls,
    shared: !context.resolve,
  });

  page.classList.add("invoices-review-page", "invoices-review-actions");
  page.dataset.reminderReview = "";
  for (const radio of page.querySelectorAll("input")) radio.name = form.id + "-preview";
  if (!context.resolve) await renderSingle(page, context);
  if (!form.element?.isConnected || !panel.isConnected || panel.hidden) return;

  const app = showPage(panel, form, opener, page);

  bindPage(page, controls, app);
  if (context.resolve) bindRecipientPreview(app, context.resolve);
}

async function renderSingle(page, { invoice, display }) {
  const content = await renderDialogContent("invoice", display);

  bindRecipientMedia(content, invoice);
  page.querySelector("[data-review-invoice]").append(content);
  positionReview(page, content);
}
