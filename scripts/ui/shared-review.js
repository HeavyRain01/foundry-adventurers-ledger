import { prepareLoot } from "../invoices/party-loot-core.js";
import { fundPrices } from "../invoices/party-funding-core.js";
import { wallet } from "./party-management.js";
import { bindPreview } from "./party-preview.js";
import { showDeliveryReceipt } from "./delivery-receipt.js";
import { createSharedQuote } from "../invoices/shared-quote-core.js";
import { dialog, translate } from "./dialogs.js";
import { composerError, displayErrors } from "./composer-validation.js";
import { reviewIdentity } from "./transaction-review.js";
import { reviewOpener } from "./composer-controls.js";
import { termProblems } from "../invoices/shared-draft-core.js";
import { sharedErrors } from "./shared-validation.js";
import { recheckQuoteItems } from "./quote-item-input.js";

function reviewContext(record, schedule) {
  const actors = record.shares.map((share) => ({
    ...share,
    image: game.actors.get(share.actorId)?.img,
  }));
  return {
    actors,
    shared: true,
    scheduleLabel: schedule.label,
    recipientCount:
      translate("Shared.Actors", { count: actors.length }) + " · " + translate("Shared.Everyone"),
  };
}

function previewRecord({ services, quote, pairs }, selection) {
  const recipients = [quote.snapshot];
  for (const { actorId, recipientId } of pairs) {
    const target = services.retarget(quote.snapshot, actorId, recipientId);
    if (!target?.snapshot) return { error: target?.error ?? "Shared.InvalidRecipient" };
    recipients.push(target.snapshot);
  }
  return {
    record: prepareLoot(
      fundPrices(
        createSharedQuote({ id: "preview", quote: quote.snapshot, recipients, ...selection }),
        wallet,
      ),
    ),
  };
}

async function commitShared(input, selection, app) {
  const { form, services, quote, pairs, schedule, sent, controller } = input;
  if (
    !(await recheckQuoteItems(form)) ||
    !form.closest("[data-shared-mode]") ||
    !form.isConnected ||
    controller.current()?.snapshot !== quote.snapshot ||
    JSON.stringify(controller.additional()) !== JSON.stringify(pairs) ||
    JSON.stringify(services.readSchedule().draft) !== JSON.stringify(schedule.draft)
  )
    return ui.notifications.warn(translate("CatalogPreviewChanged"));
  const outcome = await services.shared.issue(quote, pairs, selection, schedule.draft);
  if (!outcome?.id) return ui.notifications.warn(translate(outcome?.error || "Shared.Failed"));
  const manager = form.closest(".application");
  const sendingPane = form.closest("[data-pane-key]");
  await app.close();
  const returned = await sent();
  if (!schedule.draft) return services.shared.openById(outcome.id);
  const origin = returned?.dataset?.paneKey ?? sendingPane?.dataset.paneKey;
  await scheduledReceipt(manager, origin, input, outcome.id);
}

function reviewButtons(input, selection) {
  const { schedule } = input;
  return [
    {
      action: "back",
      label: translate("BackToEdit"),
      callback: (event, button, app) => app.close(),
    },
    {
      action: "issue",
      label: translate(schedule.draft ? "ScheduleConfirm" : "Shared.Send"),
      callback: async (event, button, app) => {
        if (app.element.inert) return;
        app.element.inert = true;
        try {
          await commitShared(input, selection, app);
        } finally {
          if (app.element) app.element.inert = false;
        }
      },
    },
  ];
}
export async function reviewShared(input) {
  const { form, quote, pairs, schedule } = input;
  const selection = { split: true, approval: "everyone", weights: Array(pairs.length + 1).fill(1) };
  const issues = termProblems(quote.snapshot);
  if (schedule.draft && schedule.draft.mode !== "once") issues.push("OnceOnly");
  if (issues.length) return displayErrors(form, sharedErrors(form, issues), true);
  const { record, error } = previewRecord(input, selection);
  if (error)
    return composerError(form, translate(error), form.querySelector("[data-recipient-picker]"));
  if (!record) return displayErrors(form, sharedErrors(form, ["InvalidQuantity"]), true);
  return openReview(input, record, selection);
}
async function openReview(input, record, selection) {
  const { form, schedule } = input;
  const closed = Promise.withResolvers();
  const opener = reviewOpener(form);
  const identity = reviewIdentity();
  await dialog(
    "transaction-review",
    translate("Review"),
    reviewContext(record, schedule),
    reviewButtons(input, selection),
    {
      ...identity,
      classes: [...identity.classes, "invoices-shared"],
      render: (event, app) => bindPreview(app, record, selection),
      position: { width: 594 },
      form: { closeOnSubmit: false },
      close: () => {
        closed.resolve();
        opener?.focus();
      },
    },
  );
  return closed.promise;
}
function scheduledReceipt(manager, origin, { services, quote, pairs, schedule }, seriesId) {
  const recipients = [quote.snapshot, ...pairs];
  const actors = translate("Shared.Actors", { count: recipients.length });
  return showDeliveryReceipt(manager, origin, {
    seriesId,
    recipients,
    title: translate("Shared.Scheduled"),
    summary: [schedule.label, actors].filter(Boolean).join(" · "),
    links: { schedule: () => services.shared.openById(seriesId) },
  });
}
