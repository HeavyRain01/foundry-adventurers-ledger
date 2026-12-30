import { SharedAction } from "../../domains/transactions/shared/shared-options-core.js";
import { tenderIntents } from "../currencies/wallet-payment.js";
import { paintSaving } from "./party-saving.js";
import {
  sharedLines,
  validShare,
} from "../../domains/transactions/shared/terms/shared-quote-core.js";
import { paymentAvailability } from "../../domains/transactions/settlement/payment-core.js";
import { paymentState } from "../../infrastructure/foundry/foundry-payment.js";
import { choiceTargets } from "../../domains/transactions/shared/loot/party-choices-core.js";
import { fundsIssue } from "./party-management.js";
import { sharedText } from "./shared-context.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";

export function showProblem(root, key, message) {
  const alert = root.querySelector("[data-shared-error]");

  if (!alert) return;
  alert.hidden = false;
  alert.textContent = message || sharedText(key);
  alert.scrollIntoView({ block: "nearest" });
}

export function failedRequest(entry, type, recipientId) {
  const { record, root, view } = entry;
  const target =
    type === SharedAction.FINALIZE ? undefined : (recipientId ?? view.actingFor ?? game.user.id);
  const last =
    [SharedAction.APPROVE, SharedAction.APPROVE_FOR].includes(type) &&
    record.votes.length + 1 === record.snapshot.approvers.length;
  const issue = fundsIssue(record, last ? undefined : target);

  showProblem(
    root,
    "Failed",
    issue || (record.version === 2 && translate(last ? "Split.ApprovalBlocked" : "Split.Retry")),
  );
}

function clearPending(entry, requestId) {
  if (entry.pending?.requestId !== requestId) return;
  entry.pending = null;
  entry.queue = [];
  paintSaving(entry);
}

function trackIntent(entry, record, requestId, type, fields) {
  if (
    game.user.isGM &&
    (record.version !== 2 ||
      ![SharedAction.ADJUST, SharedAction.ROLL_LOOT, SharedAction.CHOOSE_LOOT].includes(type))
  )
    return false;

  const { actorId, index, copy, amount, choices } = fields;

  delete entry.expiredApproval;
  entry.pending = {
    requestId,
    actorId,
    index,
    copy,
    amount,
    choices,
    type,
    revision: record.revision,
  };

  return true;
}

export async function sendIntent(entry, record, actions, type, fields) {
  if (entry.pending && record.version === 2) return;
  if ([SharedAction.APPROVE, SharedAction.APPROVE_FOR].includes(type))
    fields = { ...fields, tenders: tenderIntents(entry.root) };

  const requestId = foundry.utils.randomID();
  const track = trackIntent(entry, record, requestId, type, fields);
  const actingFor = fields.actingFor ?? entry.view.actingFor;
  const saving = track && (type === SharedAction.CHOOSE_LOOT || type === SharedAction.ROLL_LOOT);

  if (saving) {
    paintSaving(entry);
    expire(entry, record, requestId);
  }

  let reply;

  try {
    reply = await actions.submit(record, type, { ...fields, requestId, actingFor });
  } catch (error) {
    if (saving && entry.pending?.requestId !== requestId) return;
    clearPending(entry, requestId);
    failedRequest(entry, type, fields.recipientId);
    throw error;
  }
  if (saving && entry.pending?.requestId !== requestId) return;
  if (!reply) {
    clearPending(entry, requestId);

    return failedRequest(entry, type, fields.recipientId);
  }
  if (track && !saving) expire(entry, record, requestId);
}

function expire(entry, record, requestId) {
  window.setTimeout(() => {
    if (entry.root.isConnected && entry.pending?.requestId === requestId) {
      showProblem(entry.root, "NotUpdated");
      // Unlock the controls, but still identify the first update after an offline approval.
      if (record.version === 2 && entry.pending.type === SharedAction.APPROVE)
        entry.expiredApproval = { requestId, type: SharedAction.APPROVE };
      if (record.version === 2) clearPending(entry, requestId);
    }
  }, 4500);
}

export function appliedLoot(record, pending) {
  if (!record.loot || ![SharedAction.CHOOSE_LOOT, SharedAction.ROLL_LOOT].includes(pending.type))
    return false;

  const targets = choiceTargets(record, pending);

  return (
    targets.length > 0 && targets.every(({ pool, amount }) => appliedChoice(pool, pending, amount))
  );
}

function appliedChoice(pool, pending, amount) {
  if (pending.revision < pool.resetRevision) return false;
  if (pending.type === SharedAction.CHOOSE_LOOT)
    return pool.answers.some(
      (row) =>
        row.actorId === pending.actorId && row.revision > pending.revision && row.amount === amount,
    );

  return (
    pool.closed ||
    pool.rolling?.ticket > pending.revision ||
    pool.rolling?.entries.some((row) => row.actorId === pending.actorId && row.score)
  );
}

function validOffer(record, fields) {
  if (!validShare(sharedLines(record), fields.amounts)) return false;

  const lines = record.snapshot.lines;

  if (!lines.length) return true;

  const actor = game.actors.get(fields.actorId);

  if (!actor) return false;

  const balances = paymentAvailability(paymentState(actor), lines);

  return fields.amounts.every((amount, index) => amount <= balances[index]);
}

export function submissionValid(record, root, type, fields) {
  if (type !== "offer" && type !== "confirm") return true;

  const offer =
    type === "confirm" ? record.shares.find((row) => row.actorId === fields.actorId) : fields;

  if (validOffer(record, offer)) return true;
  showProblem(root, type === "confirm" ? "NoFunds" : "Funds");

  return false;
}
