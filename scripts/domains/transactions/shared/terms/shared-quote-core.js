import { SharedStatus } from "../shared-options-core.js";
import { SPLIT_UNIT } from "../../../currencies/conversion/conversion-options-core.js";
import { isCoin } from "../../../currencies/tenders/tender-core.js";
import { supportedShare } from "../../../currencies/conversion/coin-pieces-core.js";
import { poolTerms } from "../../../currencies/conversion/exchange-terms-core.js";
import { amountScale } from "../../../../core/denominations.js";
import { amountUnits } from "../../../../core/amount.js";
import { balancedAmounts } from "./party-balance-core.js";
import { invoicePair } from "../../issuance/issuance-core.js";
import { validRewardQuote } from "../../settlement/reward-core.js";
import { MAX_PRICE_LINES } from "../../../currencies/tenders/tender-core.js";

export const SHARED_QUOTE_VERSION = 2;

export function supportedShared(record) {
  return record?.version === 1 || record?.version === SHARED_QUOTE_VERSION;
}

function validId(identifier) {
  return typeof identifier === "string" && identifier.trim().length > 0;
}

function voters(recipients, approval, representatives) {
  if (!Array.isArray(recipients) || recipients.length < 2) return null;

  const actors = new Set();
  const players = new Set();

  for (const pair of recipients) {
    if (!validId(pair?.actorId) || !validId(pair.recipientId) || actors.has(pair.actorId))
      return null;
    actors.add(pair.actorId);
    players.add(pair.recipientId);
  }
  if (approval === "everyone") return [...players];
  if (approval !== "representatives" || !Array.isArray(representatives)) return null;

  const appointed = [...new Set(representatives)];

  return appointed.length && appointed.every((player) => players.has(player)) ? appointed : null;
}

function supportedLine(line, reward) {
  if (!line || line.secret || !["actor", "item", "currency"].includes(line.kind)) return false;
  if (!reward && line.kind === "currency") return false;
  if (line.kind !== "actor" && (line.precision || line.documentType === "ActiveEffect"))
    return false;

  return (
    Number.isInteger(amountScale(line.precision)) &&
    typeof line.amount === "number" &&
    amountUnits(line.amount, line.precision) > 0
  );
}

function sharedTerms(quote, split, projected) {
  const {
    lines = [],
    rewards = [],
    catalog,
    actorId,
    actorName,
    recipientId,
    recipientName,
    ...details
  } = quote;

  if (!Array.isArray(lines) || !Array.isArray(rewards) || catalog?.rollPlan) return null;
  if (!lines.length && !rewards.length && !(projected && quote.pendingRollTerms?.length))
    return null;
  if (!split && lines.length && rewards.length) return null;
  if (
    !lines.every((line) => supportedLine(line, false)) ||
    !rewards.every((line) => supportedLine(line, true))
  )
    return null;
  if (lines.length > MAX_PRICE_LINES || !validRewardQuote(rewards)) return null;

  return structuredClone({ ...details, ...(catalog && { catalog }), lines, rewards });
}

function fromUnits(units, precision) {
  const amount = Number(units) / amountScale(precision);

  return amountUnits(amount, precision) === Number(units) ? amount : null;
}

// Leave indivisible remainders unassigned until someone claims them.
function portion(line, weight, total) {
  const units = BigInt(amountUnits(line.amount, line.precision));

  return fromUnits((units * BigInt(weight)) / total, line.precision);
}

export function startingShares(terms, recipients, weights) {
  const lines = [...(terms.lines ?? []), ...(terms.rewards ?? [])];

  if (weights === undefined) return recipients.map(() => lines.map(() => 0));
  if (!Array.isArray(weights) || weights.length !== recipients.length) return null;
  if (!Array.from(weights).every((weight) => Number.isSafeInteger(weight) && weight >= 0))
    return null;

  const total = weights.reduce((sum, weight) => sum + BigInt(weight), 0n);

  if (!total) return null;

  const amounts = weights.map((weight) =>
    lines.map((line) => (!isCoin(line) ? 0 : portion(line, weight, total))),
  );

  return amounts.flat().includes(null) ? null : amounts;
}

function preparedTerms({ quote, split, recipients, offerUnits, projected }, paymentState) {
  const snapshot = sharedTerms(quote, split, projected);

  if (!split || !snapshot?.exchange) return snapshot;

  const states =
    paymentState && snapshot.lines.length
      ? recipients.map((pair) => paymentState(pair.actorId))
      : [];
  const terms = poolTerms(snapshot, recipients.length, states);

  if (offerUnits && offerUnits !== priceUnits(terms)) return null;

  return terms;
}

// A changed wallet can alter which price unit permits a fair split. Do not reinterpret a pinned offer.
export function priceUnits(snapshot) {
  const units = snapshot.lines.map((line) => [line.kind, line.path, line.match, line.precision]);

  if (snapshot.exchange?.splitUnit === SPLIT_UNIT.EXACT)
    units.push(
      snapshot.exchange.coins.map(({ path, match, precision, weight }) => [
        path,
        match,
        precision,
        weight,
      ]),
    );

  return JSON.stringify(units);
}

// Input is one prepared group from prepareGroup. Keep the party total only once.
export function createSharedQuote(group, paymentState) {
  const { id: quoteId, quote, recipients, approval } = group;
  const { representatives, weights, split = false } = group;
  const approvers = voters(recipients, approval, representatives);

  if (!approvers || !validId(quoteId) || !quote) return null;
  if (split && approval !== "everyone") return null;

  const terms = preparedTerms(group, paymentState);
  const amounts =
    terms && (split ? evenShares(terms, recipients) : startingShares(terms, recipients, weights));

  if (!amounts) return null;

  return {
    id: quoteId,
    version: split ? SHARED_QUOTE_VERSION : 1,
    revision: 0,
    status: SharedStatus.PENDING,
    snapshot: { ...terms, approval, approvers, ...(weights && { weights: [...weights] }) },
    shares: recipients.map((pair, index) => ({
      ...invoicePair(pair),
      amounts: amounts[index],
      state: amounts[index].some(Boolean) ? "offered" : "unanswered",
    })),
    votes: [],
    awards: [],
    rolls: [],
  };
}

export function sharedLines({ snapshot }) {
  return [...snapshot.lines, ...snapshot.rewards];
}

function evenShares(snapshot, recipients) {
  const columns = sharedLines({ snapshot }).map((line) => {
    if (!isCoin(line)) return recipients.map(() => 0);

    const total = BigInt(amountUnits(line.amount, line.precision));

    return balancedAmounts(
      line,
      total,
      recipients.map(() => total),
    );
  });

  if (columns.flat().includes(null)) return null;

  return recipients.map((recipient, rank) => columns.map((column) => column[rank]));
}

export function validShare(lines, amounts) {
  return (
    Array.isArray(amounts) &&
    lines.length === amounts.length &&
    lines.every(
      (line, index) =>
        typeof amounts[index] === "number" &&
        amountUnits(amounts[index], line.precision) !== null &&
        supportedShare(line, amounts[index]) &&
        amounts[index] <= line.amount,
    )
  );
}

export function sharedProgress(record) {
  return sharedLines(record).map((line, index) => {
    const total = amountUnits(line.amount, line.precision);
    const allocated = record.shares.reduce(
      (sum, share) => sum + BigInt(amountUnits(share.amounts[index], line.precision)),
      0n,
    );
    const difference = BigInt(total) - allocated;

    return {
      remaining: difference > 0n ? fromUnits(difference, line.precision) : 0,
      excess: difference < 0n ? fromUnits(-difference, line.precision) : 0,
    };
  });
}

export function suggestedAmount(record, actorId, index, mode, percent) {
  const line = sharedLines(record)[index];
  const share = record.shares.find((entry) => entry.actorId === actorId);

  if (!share || !Number.isInteger(index) || !line) return null;
  if (mode === "equal") return portion(line, 1, BigInt(record.shares.length));
  if (mode === "percentage") {
    const points = amountUnits(percent, 2);

    return points !== null && points <= 10000 ? portion(line, points, 10000n) : null;
  }
  if (mode !== "remainder") return null;

  const remaining = sharedProgress(record)[index].remaining;

  if (!remaining) return null;

  const current = amountUnits(share.amounts[index], line.precision);

  return fromUnits(current + amountUnits(remaining, line.precision), line.precision);
}
