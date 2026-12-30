import { SCHEDULE_MODE } from "../../domains/scheduling/schedule-options-core.js";
import { initialOffers } from "../../domains/transactions/shared/terms/party-start-core.js";
import { sharedDraft } from "../../domains/transactions/shared/terms/shared-preview-core.js";
import { fundPrices } from "../../domains/transactions/shared/split/party-funding-core.js";
import { wallet } from "./party-management.js";
import { bindPreview } from "./party-preview.js";
import { showDeliveryReceipt } from "../notifications/delivery-receipt.js";
import { priceUnits } from "../../domains/transactions/shared/terms/shared-quote-core.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";
import { composerError, displayErrors } from "../compose/composer-validation.js";
import { reviewPage, withAlert } from "../compose/review-page.js";
import { termProblems } from "../../domains/transactions/shared/terms/shared-draft-core.js";
import { sharedErrors } from "./shared-validation.js";
import { recheckQuoteItems } from "../compose/quotes/quote-item-input.js";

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

const proposals = new WeakMap();

// Restore proposed amounts and pins only when the party, units and terms still match.
function restoreProposal(form, record, selection) {
  const { lines, rewards } = record.snapshot;
  const party = record.shares.map(({ actorId, recipientId }) => [actorId, recipientId]);
  const key = JSON.stringify([party, lines, rewards, priceUnits(record.snapshot)]);
  const previous = proposals.get(form);

  if (
    previous?.key === key &&
    previous.selection.offers &&
    initialOffers(record, previous.selection.offers)
  ) {
    selection.offers = record.shares;
    if (record.snapshot.exchange) selection.offerUnits = priceUnits(record.snapshot);
  }
  proposals.set(form, { key, selection });
}

function previewRecord({ services, quote, pairs, form }, selection) {
  const recipients = [quote.snapshot];

  for (const { actorId, recipientId } of pairs) {
    const target = services.retarget(quote.snapshot, actorId, recipientId);

    if (!target?.snapshot) return { error: target?.error ?? "Shared.InvalidRecipient" };
    recipients.push(target.snapshot);
  }

  const record = sharedDraft(
    { id: "preview", quote: quote.snapshot, recipients, ...selection },
    { paymentState: wallet },
  );

  if (!record) return {};
  restoreProposal(form, record, selection);

  return { record: fundPrices(record, wallet) };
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

  const outcome = await services.shared.issue(
    withAlert(form, quote),
    pairs,
    selection,
    schedule.draft,
  );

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

  if (schedule.draft && schedule.draft.mode !== SCHEDULE_MODE.ONCE) issues.push("OnceOnly");
  if (issues.length) return displayErrors(form, sharedErrors(form, issues), true);

  const { record, error } = previewRecord(input, selection);

  if (error)
    return composerError(form, translate(error), form.querySelector("[data-recipient-picker]"));
  if (!record) return displayErrors(form, sharedErrors(form, ["InvalidQuantity"]), true);

  return openReview(input, record, selection);
}

async function openReview(input, record, selection) {
  const { form, schedule } = input;

  return reviewPage(form, reviewContext(record, schedule), reviewButtons(input, selection), (app) =>
    bindPreview(app, record, selection),
  );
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
