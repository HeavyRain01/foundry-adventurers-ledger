import { reviewOpener } from "./composer-controls.js";
import { MODULE_ID } from "../core/identity.js";
import { dialog, observe, translate } from "./dialogs.js";
import { windowContext } from "./invoice-windows.js";
import { showAvailability } from "./invoice-response.js";
import { bindRecipientMedia } from "./recipient-invoice.js";
import { renderDialogContent } from "./templates/dom.js";

const REVIEW_CLASSES = [
  "invoices-dialog",
  "invoices-editor-dialog",
  "invoices-player-invoice",
  "invoices-review-actions",
];

function bindPreview(app, quote, pairs, retarget) {
  const root = app.element;
  root.querySelector(".form-footer").prepend(root.querySelector("[data-review-count]"));
  let revision = 0;
  const body = root.querySelector("[data-review-invoice]");
  async function show() {
    const attempt = ++revision;
    const { actorId, recipientId } = pairs[Number(root.querySelector("input:checked").value)];
    const { snapshot, error } = retarget(quote, actorId, recipientId);
    if (error) {
      body.textContent = translate(error);
      return;
    }
    const invoice = { snapshot, status: "pending" };
    const display = { ...windowContext(invoice, false, true), transactionReview: true };
    const content = await renderDialogContent("invoice", display);
    if (revision !== attempt || !root.isConnected) return;
    bindRecipientMedia(content, invoice);
    showAvailability(content, invoice, display.charges, display.affordable);
    body.replaceChildren(content);
    app.setPosition({ left: null, top: null, height: "auto" });
  }
  root
    .querySelector(".invoices-preview-recipient")
    .addEventListener("change", () => observe(show()));
  observe(show());
}

function reviewButtons(count, send, scheduled, saveLabel) {
  let busy = false;
  return [
    {
      action: "back",
      label: translate("BackToEdit"),
      callback: (event, button, app) => app.close(),
    },
    {
      action: "issue",
      label:
        saveLabel ??
        (scheduled
          ? translate("ScheduleConfirm")
          : translate(count === 1 ? "SendToOne" : "SendToMany", { count })),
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
  const closed = Promise.withResolvers();
  await dialog(
    "transaction-review",
    translate("Review"),
    { ...context, scheduleLabel },
    reviewButtons(pairs.length, send, scheduleLabel, saveLabel),
    {
      ...reviewIdentity(),

      position: { width: Math.min(window.innerWidth, 594) },
      form: { closeOnSubmit: false },
      render: (event, app) => bindPreview(app, quote, pairs, retarget),
      close: restoreFocus(closed, opener),
    },
  );
  await closed.promise;
}

function restoreFocus(closed, opener) {
  return () => {
    closed.resolve();
    if (opener?.isConnected) opener.focus();
  };
}

function reviewIdentity() {
  return {
    id: MODULE_ID + "-review-" + foundry.utils.randomID(),
    classes: REVIEW_CLASSES,
    modal: true,
  };
}
