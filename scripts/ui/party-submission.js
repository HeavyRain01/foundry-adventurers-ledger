import { sharedLines, validShare } from "../invoices/shared-quote-core.js";
import { paymentAvailability } from "../invoices/payment-core.js";
import { paymentState } from "../invoices/foundry-payment.js";
import { lootPool } from "../invoices/party-loot-core.js";
import { fundsIssue } from "./party-management.js";
import { sharedText } from "./shared-context.js";
import { translate } from "./dialogs.js";
export function showProblem(root, key, message) {
  const alert = root.querySelector("[data-shared-error]");
  if (!alert) return;
  alert.hidden = false;
  alert.textContent = message || sharedText(key);
  alert.scrollIntoView({ block: "nearest" });
}

export function failedRequest(entry, type, recipientId) {
  const { record, root, view } = entry;
  const target = type === "finalize" ? undefined : (recipientId ?? view.actingFor ?? game.user.id);
  const last =
    ["approve", "approveFor"].includes(type) &&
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
}

function trackIntent(entry, record, requestId, type, fields) {
  if (
    game.user.isGM &&
    (record.version !== 2 || !["adjust", "rollLoot", "chooseLoot"].includes(type))
  )
    return false;
  const { actorId, index, copy, amount } = fields;
  entry.pending = { requestId, actorId, index, copy, amount, type, revision: record.revision };
  return true;
}

export async function sendIntent(entry, record, actions, type, fields) {
  if (entry.pending && record.version === 2) return;
  const requestId = foundry.utils.randomID();
  const track = trackIntent(entry, record, requestId, type, fields);
  const actingFor = fields.actingFor ?? entry.view.actingFor;
  let reply;
  try {
    reply = await actions.submit(record, type, { ...fields, requestId, actingFor });
  } catch (error) {
    clearPending(entry, requestId);
    failedRequest(entry, type, fields.recipientId);
    throw error;
  }
  if (!reply) {
    clearPending(entry, requestId);
    return failedRequest(entry, type, fields.recipientId);
  }
  if (track) expire(entry, record, requestId);
}
function expire(entry, record, requestId) {
  window.setTimeout(() => {
    if (entry.root.isConnected && entry.pending?.requestId === requestId) {
      showProblem(entry.root, "NotUpdated");
      if (record.version === 2) {
        entry.pending = null;
        entry.queue = [];
      }
    }
  }, 4500);
}

export function appliedLoot(record, pending) {
  const pool = lootPool(record, pending);
  if (!pool || pending.revision < pool.resetRevision) return false;
  if (pending.type === "chooseLoot")
    return pool.answers.some(
      (row) =>
        row.actorId === pending.actorId &&
        row.revision > pending.revision &&
        row.amount === pending.amount,
    );
  if (pending.type !== "rollLoot") return false;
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
