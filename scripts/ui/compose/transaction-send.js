import { withAlert } from "./review-page.js";
import { reviewShared } from "../shared/shared-review.js";
import { recheckQuoteItems } from "./quotes/quote-item-input.js";
import { customTableDraft } from "./quotes/custom-table.js";
import { invoiceTerms } from "./composer.js";
import { openTransactionReview } from "./transaction-review.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";
import { recipientReady } from "./recipients/recipient-picker.js";
import { showDeliveryReceipt } from "../notifications/delivery-receipt.js";
import { composerError } from "./composer-validation.js";

async function deliverGroup(services, quote, pairs, onIssued) {
  const groupName = (
    quote.snapshot.title ||
    quote.snapshot.catalog?.service?.name ||
    quote.snapshot.description ||
    translate("Compose")
  ).slice(0, 100);
  const batch = await services.sendBatch(
    { ...quote.details, groupName },
    pairs,
    quote.snapshot,
    onIssued,
  );

  if (batch.held) ui.notifications.warn(translate("HeldRoll"));
  if (batch.error) ui.notifications.warn(translate(batch.error));
  else if (batch.remaining)
    ui.notifications.warn(translate("BatchIncomplete", { count: batch.remaining }));

  return batch.batchId && (batch.error || batch.remaining || batch.held ? "partial" : true);
}

async function sendReviewed(form, controller, services, sent, quote, pairs, schedule) {
  if (!(await recheckQuoteItems(form))) {
    ui.notifications.warn(translate("ItemInputUnavailable"));

    return false;
  }

  const current = controller.current();

  if (
    !form.isConnected ||
    current?.snapshot !== quote.snapshot ||
    JSON.stringify(controller.additional()) !== JSON.stringify(pairs)
  ) {
    ui.notifications.warn(translate("CatalogPreviewChanged"));

    return false;
  }

  const live = services.readSchedule();

  if (live.error || JSON.stringify(schedule.draft) !== JSON.stringify(live.draft)) {
    ui.notifications.warn(translate(live.error || "CatalogPreviewChanged"));

    return false;
  }

  return commitDelivery(form, services, sent, withAlert(form, current), pairs, schedule);
}

async function commitDelivery(form, services, sent, current, pairs, schedule) {
  const source = { ...invoiceTerms(form), ...customTableDraft(form) };
  const recipients = [];
  const onIssued = (snapshot, invoiceId) => recipients.push({ ...snapshot, id: invoiceId });
  const delivery = await deliver(services, { ...current, source }, pairs, schedule, onIssued);

  if (!delivery) return false;

  const manager = form.closest(".application");
  const sendingPane = form.closest("[data-pane-key]");
  // A catalog launch replaces Compose with its originating page after delivery.
  const returnedPane = await sent();

  if (delivery === "partial") return true;

  const origin = returnedPane?.dataset?.paneKey ?? sendingPane?.dataset.paneKey;

  await showDeliveryReceipt(manager, origin, {
    seriesId: delivery.seriesId,
    updated: !!services.record,
    recipients: delivery.seriesId ? [current.snapshot, ...pairs] : recipients,
    links: services.receiptLinks,
  });

  return true;
}

async function deliver(services, current, pairs, schedule, onIssued) {
  if (services.record || schedule.draft) {
    const args = [current.details, pairs, current.snapshot, schedule.draft, current.source];
    const queued = services.record
      ? await services.save(services.record.restoreTarget ?? services.record, ...args)
      : await services.queue(...args);

    if (queued.error) {
      ui.notifications.warn(translate(queued.error));

      return false;
    }
    if (queued.warning) ui.notifications.warn(translate(queued.warning));

    return { seriesId: services.record?.id ?? queued.seriesId };
  } else if (pairs.length) {
    return deliverGroup(services, current, pairs, onIssued);
  } else {
    const error = await services.issue(current, onIssued);

    if (error) {
      ui.notifications.warn(translate(error));

      return error === "HeldRoll" && "partial";
    }
  }

  return true;
}

function scheduleProblem(form, key) {
  const editor = form.closest("[data-transaction]").querySelector("[data-schedule-editor]");

  composerError(form, translate(key), editor);
}

export function bindSend(form, controller, services, sent) {
  form.addEventListener("submit", (event) => event.preventDefault());

  let reviewing = false;

  return review;

  async function review(direct) {
    if (reviewing || !form.isConnected || !recipientReady(form)) return;

    const quote = controller.current();

    if (!quote?.snapshot) return;

    const pairs = controller.additional();
    const schedule = services.readSchedule();

    if (schedule.error) return scheduleProblem(form, schedule.error);
    reviewing = true;
    try {
      if (form.closest("[data-shared-mode]")) {
        if (direct) return false;

        return await reviewShared({ form, controller, quote, pairs, schedule, services, sent });
      }

      return await reviewIndividual(
        { form, controller, services, sent, quote, pairs, schedule },
        direct,
      );
    } finally {
      reviewing = false;
    }
  }
}

async function deliverDirect(form, services, snapshot, pairs, commit) {
  for (const { actorId, recipientId } of [snapshot, ...pairs]) {
    const { error } = services.retarget(snapshot, actorId, recipientId);

    if (error) return ui.notifications.warn(translate(error));
  }

  const host = form.closest("[data-transaction]");

  host.inert = true;
  try {
    return await commit();
  } finally {
    host.inert = false;
  }
}

async function reviewIndividual(
  { form, controller, services, sent, quote, pairs, schedule },
  direct,
) {
  const commit = () => sendReviewed(form, controller, services, sent, quote, pairs, schedule);

  if (direct) return await deliverDirect(form, services, quote.snapshot, pairs, commit);
  await openTransactionReview(
    form,
    quote.snapshot,
    pairs,
    services.retarget,
    commit,
    schedule.label,
    services.record && translate("SaveSchedule"),
  );

  return !form.isConnected;
}
