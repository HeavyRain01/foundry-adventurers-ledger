import { reviewOpener } from "./composer-controls.js";
import { MODULE_ID } from "../core/identity.js";
import { dialog, observe, translate } from "./dialogs.js";
import { invoicePosition, windowContext } from "./invoice-windows.js";
import { bindRecipientMedia } from "./recipient-invoice.js";
import { renderDialogContent } from "./templates/dom.js";

const REVIEW_CLASSES = [
  "invoices-dialog",
  "invoices-editor-dialog",
  "invoices-player-invoice",
  "invoices-review-actions",
];

function bindPreview(app, quote, pairs, retarget, partyTotals) {
  bindRecipientPreview(app, (index) => {
    const { actorId, recipientId } = pairs[index];
    const { snapshot, error } = retarget(quote, actorId, recipientId);
    if (error) return { error };
    const invoice = { snapshot, status: "pending" };
    return {
      invoice,
      display: { ...windowContext(invoice, false, true), transactionReview: true, partyTotals },
    };
  });
}

async function renderInvoice({ display, invoice }) {
  const content = await renderDialogContent("invoice", display);
  bindRecipientMedia(content, invoice);
  return content;
}

export function bindRecipientPreview(app, resolve, render = renderInvoice) {
  const root = app.element;
  root.querySelector(".form-footer").prepend(root.querySelector("[data-review-count]"));
  let revision = 0;
  const body = root.querySelector("[data-review-invoice]");
  async function show() {
    const attempt = ++revision;
    const index = Number(root.querySelector("[name=previewActor]:checked").value);
    const view = resolve(index);
    if (view.error) {
      body.textContent = translate(view.error);
      return;
    }
    const content = await render(view);
    if (revision !== attempt || !root.isConnected) return;
    body.replaceChildren(content);
    app.setPosition({ left: null, top: null, height: "auto" });
  }
  root
    .querySelector(".invoices-preview-recipient")
    .addEventListener("change", () => observe(show()));
  observe(show());
}

function deliveryLabel(count, scheduled) {
  return scheduled
    ? translate("ScheduleConfirm")
    : translate(count === 1 ? "SendToOne" : "SendToMany", { count });
}

function reviewButtons(count, send, scheduled, saveLabel) {
  let busy = false;
  const back = {
    action: "back",
    label: translate("BackToEdit"),
    callback: (event, button, app) => app.close(),
  };
  if (!send) return [back];
  return [
    back,
    {
      action: "issue",
      label: saveLabel ?? deliveryLabel(count, scheduled),
      callback: async (event, button, app) => {
        if (busy) return;
        busy = true;
        const root = app.element;
        root.inert = true;
        try {
          if (await send()) await app.close();
        } finally {
          root.inert = false;
          busy = false;
        }
      },
    },
  ];
}

function reviewActors(quote, pairs, retarget) {
  const actors = [];
  for (const { actorId, recipientId } of pairs) {
    const { snapshot, error } = retarget(quote, actorId, recipientId);
    if (error) return { error };
    actors.push({ ...snapshot, image: game.actors.get(actorId).img });
  }
  const count = actors.length;
  return {
    actors,
    recipientCount: translate(count === 1 ? "OneReviewRecipient" : "ReviewRecipients", { count }),
  };
}

export async function openTransactionReview(
  form,
  quote,
  additional,
  retarget,
  send,
  scheduleLabel,
  saveLabel,
) {
  const pairs = [quote, ...additional];
  const context = reviewActors(quote, pairs, retarget);
  if (context.error) return ui.notifications.warn(translate(context.error));
  const opener = reviewOpener(form);
  const buttons = reviewButtons(pairs.length, send, scheduleLabel, saveLabel);
  if (!send) context.recipientCount = translate("Shared.MixedPreview");
  const closed = Promise.withResolvers();
  await dialog("transaction-review", translate("Review"), { ...context, scheduleLabel }, buttons, {
    ...reviewIdentity(),
    form: { closeOnSubmit: false },
    render: (event, app) => bindPreview(app, quote, pairs, retarget, !send),
    close: restoreFocus(closed, opener),
  });
  await closed.promise;
}

function restoreFocus(closed, opener) {
  return () => {
    closed.resolve();
    if (opener?.isConnected) opener.focus();
  };
}

export function reviewIdentity() {
  return {
    id: MODULE_ID + "-review-" + foundry.utils.randomID(),
    classes: REVIEW_CLASSES,
    position: invoicePosition(),
    modal: true,
  };
}
