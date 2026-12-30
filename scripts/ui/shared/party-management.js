import { partyTip } from "../../domains/transactions/shared/split/party-tip-core.js";
import {
  SharedStatus,
  SharedAction,
} from "../../domains/transactions/shared/shared-options-core.js";
import { shortageMessage } from "../currencies/converted-amount.js";
import { sharedLines } from "../../domains/transactions/shared/terms/shared-quote-core.js";
import { isCoin } from "../../domains/currencies/tenders/tender-core.js";
import { exchangeAvailability } from "../../domains/currencies/conversion/exchange-core.js";
import { canPay, allocatedPrice } from "../../domains/currencies/wallets/wallet-core.js";
import { paymentState } from "../../infrastructure/foundry/foundry-payment.js";
import { ownsActor } from "../../infrastructure/persistence/foundry-invoices.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";

const label = (key, values) => translate("Split." + key, values);

export function recipientPicker(record, view) {
  if (!game.user.isGM || record.status !== SharedStatus.PENDING) return null;

  const active = view.actingFor;
  const actors = record.shares.map((row) => ({
    ...row,
    image: game.actors.get(row.actorId)?.img,
    selected: row.actorId === view.actorId,
  }));
  const name = game.users.get(active)?.name;

  return {
    actors,
    group: "previewActor-" + foundry.utils.randomID(),
    active,
    preview: view.preview,
    note: view.preview
      ? translate("Shared.PreviewHint")
      : name
        ? label("Acting", { name })
        : label("SelectActor"),
  };
}

export function asViewer(record, viewer, view) {
  if (
    !viewer.isGM ||
    !view.actingFor ||
    record.status !== SharedStatus.PENDING ||
    record.version !== 2
  )
    return viewer;

  const player = game.users.get(view.actingFor);

  return player && !player.isGM && record.shares.some((row) => row.recipientId === player.id)
    ? player
    : viewer;
}

export function wallet(actorId) {
  const actor = game.actors.get(actorId);

  return actor ? paymentState(actor) : null;
}

function missing(share, snapshot) {
  const { lines, exchange } = snapshot;
  const actor = game.actors.get(share.actorId);
  const player = game.users.get(share.recipientId);

  if (!player || !actor || !ownsActor(actor, player))
    return label("NoAccess", { actor: share.actorName });

  const available = exchangeAvailability(paymentState(actor), lines, exchange);
  const index = lines.findIndex(
    (line, position) => share.amounts[position] > (available[position] ?? 0),
  );

  if (index < 0)
    return exchange && !canPay(paymentState(actor), allocatedPrice(snapshot, share), exchange)
      ? translate("Conversion.ExactNeeded")
      : "";

  return shortageMessage(
    share.actorName,
    exchange,
    lines[index],
    share.amounts[index],
    available[index] ?? 0,
  );
}

export function fundsIssue(record, recipientId) {
  if (record.version !== 2 || record.status !== SharedStatus.PENDING) return "";
  for (const row of record.shares) {
    if (recipientId && row.recipientId !== recipientId) continue;
    if (!game.user.isGM && row.recipientId !== game.user.id) continue;

    const problem = missing(row, record.snapshot);

    if (problem) return problem;
  }

  return "";
}

export function proxyControls(context, actors, view, record, nav) {
  const picker = recipientPicker(record, view);

  if (!picker) return {};

  const voters = actors.filter(
    (actor, index) =>
      actors.findIndex((other) => actor.recipientId === other.recipientId) === index,
  );
  const target = voters.find((actor) => actor.recipientId === view.proxy);
  const last =
    context.stage === "approval" && record.votes.length + 1 === record.snapshot.approvers.length;
  const problem = target && fundsIssue(record, last ? undefined : target.recipientId);
  const active = view.actingFor;
  const ready = !nav.mixed || nav.step === "review";
  const proxies = partyTip(record)
    ? []
    : voters
        .filter((actor) => !active || actor.recipientId === active)
        .filter((actor) => actor.proxy || (!actor.vote && context.stage === "approval" && ready))
        .map((actor) => ({
          id: actor.recipientId,
          approve: !actor.proxy,
          action: actor.proxy ? SharedAction.WITHDRAW_FOR : "proxy",
          label: label(actor.proxy ? "WithdrawFor" : "ApproveFor", { name: actor.name }),
        }));
  const resetBalance =
    context.gm && !view.preview && !active && !view.proxy && sharedLines(record).some(isCoin);

  return { picker, target, problem, proxies, resetBalance, manager: !view.preview || !active };
}

export function chooseRecipient(entry, actorId, paint) {
  const row = entry.record.shares.find((share) => share.actorId === actorId);

  if (!game.user.isGM || (actorId && !row)) return;

  // Include the default tab, even before the first explicit tab click.
  const { lines, rewards } = entry.record.snapshot;
  const step = lines.length && rewards.length ? entry.root.dataset.step : null;

  Object.assign(entry.view, { actorId, actingFor: row?.recipientId, proxy: null, step });

  return paint();
}
