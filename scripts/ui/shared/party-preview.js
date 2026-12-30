import { SharedAction } from "../../domains/transactions/shared/shared-options-core.js";
import { priceUnits } from "../../domains/transactions/shared/terms/shared-quote-core.js";
import { trackRehearsal } from "./party-saving.js";
import { previewSplit } from "../../domains/transactions/shared/split/party-split-core.js";
import { advanceSharedQuote } from "../../domains/transactions/shared/shared-negotiation-core.js";
import { ownsActor } from "../../infrastructure/persistence/foundry-invoices.js";
import { bindParty, showPartyDocument } from "./party-controls.js";
import { rememberFocus } from "./party-focus.js";
import { fundsIssue, wallet } from "./party-management.js";
import { failedRequest } from "./party-submission.js";
import { sharedContext } from "./shared-context.js";
import { renderDialogContent } from "../templates/dom.js";
import { observe } from "../../infrastructure/foundry/client-messages.js";
import { positionReview } from "../compose/transaction-review.js";

function rehearsal(entry, event, submit) {
  const button = event.target.closest("[data-shared-action]");

  if (!button) return;

  const type = button.dataset.sharedAction;
  const actorId = button.closest("[data-share-owner]")?.dataset.shareOwner;
  const index = Number(button.closest("[data-contest]")?.dataset.contest);

  observe(submit(type, { actorId, index }));
}

function access(record, dice) {
  return {
    isGM: true,
    userId: game.user.id,
    dice,
    paymentState: wallet,
    ownsActor: (player, actorId) => ownsActor(game.actors.get(actorId), game.users.get(player)),
    canConfirm: (share) => !fundsIssue(record, share.recipientId),
  };
}

async function change(entry, type, fields) {
  const { record, view } = entry;
  const voter = view.actingFor;
  const action = {
    ...fields,
    quoteId: record.id,
    revision: record.revision,
    type,
    actingFor: voter,
  };

  if (type === SharedAction.APPROVE || type === SharedAction.WITHDRAW_VOTE) {
    action.type =
      type === SharedAction.APPROVE ? SharedAction.APPROVE_FOR : SharedAction.WITHDRAW_FOR;
    action.recipientId = voter;
  }

  const dice = [];

  if (record.contest && [SharedAction.AGREE_ROLL, SharedAction.REROLL].includes(type))
    for (const contender of record.contest.contenders) {
      if (contender) dice.push((await new foundry.dice.Roll("1d100").evaluate()).total);
    }

  const policy = access(record, dice);

  if (type === SharedAction.ROLL_LOOT)
    policy.die = (await new foundry.dice.Roll("1d100").evaluate()).total;
  if (type === SharedAction.ADJUST) policy.canConfirm = () => true;

  return advanceSharedQuote(record, action, policy);
}

function positionSteps(entry) {
  const header = entry.app.element.querySelector(".invoices-review-page__header");
  const previous = header.querySelector(".invoices-invoice-steps");
  const focused = previous?.contains(document.activeElement);

  previous?.remove();

  const steps = entry.root.querySelector(".invoices-invoice-steps");

  if (!steps) return;
  header.append(steps);
  steps.onclick = entry.root.onclick;
  if (focused) steps.querySelector("[aria-current]")?.focus({ preventScroll: true });
}

async function paintPreview(entry, submit) {
  const serial = ++entry.serial;
  const context = sharedContext(entry.record, game.user, entry.view);
  const content = await renderDialogContent("shared-window", context);

  if (serial !== entry.serial || !entry.body.isConnected) return;

  const focus = entry.root && rememberFocus(entry, entry.record, true);

  entry.preview = null;
  entry.issue.disabled = false;
  entry.root = content.firstElementChild;
  if (entry.record.rolls.length > (entry.rolls ?? 0)) entry.root.dataset.reveal = "";
  entry.rolls = entry.record.rolls.length;
  entry.body.replaceChildren(entry.root);
  positionReview(entry.app.element, entry.root);
  for (const button of entry.app.element.querySelectorAll(
    ".invoices-review-page__header [data-party-journal]",
  ))
    button.onclick = () => showPartyDocument(button, entry.view);
  bindParty(
    entry,
    submit,
    () => paintPreview(entry, submit),
    (event) => rehearsal(entry, event, submit),
  );
  positionSteps(entry);
  entry.root.addEventListener("input", () => {
    entry.issue.disabled = !!entry.preview && !entry.preview.valid;
  });
  focus?.restore(entry.root);
  entry.app.setPosition({ height: "auto" });
}

// Serialize local dice as well. A second roll may start before the first evaluation returns.
function previewActions(entry, apply) {
  let pending = Promise.resolve();

  return (type, fields) => {
    const run = () => apply(type, fields);

    pending = pending.then(run, run);

    return trackRehearsal(entry, { type, ...fields }, pending);
  };
}

export function bindPreview(app, record, selection) {
  const body = app.element.querySelector("[data-review-invoice]");

  app.element
    .querySelector(".form-footer")
    .prepend(app.element.querySelector("[data-review-count]"));

  const { recipientId, actorId } = record.shares[0];

  // The GM can still distribute the initial offer. Only proposed amounts and pins are issued.
  record.autoBalance = true;

  const view = { preview: true, actingFor: recipientId, actorId };
  const issue = app.element.querySelector('.form-footer [data-action="issue"]');
  const entry = { app, body, issue, record, view, serial: 0 };
  let offers = record;
  const submit = previewActions(entry, async (type, fields) => {
    const next = await change(entry, type, fields);

    if (!next) return failedRequest(entry, type, fields.recipientId);
    if (type === SharedAction.ADJUST) {
      // Rehearsed votes, winners and rolls never enter the delivery.
      offers = previewSplit(offers, fields.actorId, fields.changes, wallet) ?? offers;
      selection.offers = offers.shares;
      if (offers.snapshot.exchange) selection.offerUnits = priceUnits(offers.snapshot);
    }
    entry.record = next;
    delete view.proxy;

    return paintPreview(entry, submit);
  });

  observe(paintPreview(entry, submit));
}
