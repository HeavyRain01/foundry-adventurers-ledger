import { SharedAction } from "../shared-options-core.js";
import { isCoin } from "../../../currencies/tenders/tender-core.js";

// Contests cover a single indivisible reward. Larger stacks stay negotiable.
export function claimants(record, index) {
  const reward = record.snapshot.rewards[index - record.snapshot.lines.length];

  if (!Number.isInteger(index) || reward?.kind !== "item" || reward.amount !== 1 || isCoin(reward))
    return [];

  return record.shares.filter((share) => share.amounts[index] === 1).map((share) => share.actorId);
}

function startContest(record, actorId, index) {
  const contenders = claimants(record, index);

  if (record.contest || contenders.length < 2 || !contenders.includes(actorId)) return false;
  record.contest = { index, contenders, consent: [actorId], round: 1 };

  return true;
}

function assignWinner(record, winner) {
  const { index } = record.contest;

  record.awards.push({ index, actorId: winner });
  for (const share of record.shares) {
    if (share.actorId !== winner && share.amounts[index]) {
      share.amounts[index] = 0;
      share.state = share.amounts.some(Boolean) ? "offered" : "unanswered";
    }
  }
  record.votes = [];
  delete record.contest;
}

function resolveContest(record, dice) {
  const { contenders, index, round } = record.contest;

  if (!Array.isArray(dice) || dice.length !== contenders.length) return false;

  const scores = contenders.map((actorId, position) => ({ actorId, score: dice[position] }));

  if (scores.some(({ score }) => !Number.isInteger(score) || score < 1 || score > 100))
    return false;

  const highest = Math.max(...dice);
  const leaders = scores.filter(({ score }) => score === highest).map(({ actorId }) => actorId);
  const winner = leaders.length === 1 ? leaders[0] : null;

  delete record.changedActor;
  delete record.adjustedBy;
  record.rolls.push({ index, round, scores, winner });
  if (winner) assignWinner(record, winner);
  else record.contest = { index, contenders: leaders, consent: leaders, round: round + 1 };

  return true;
}

// The authority supplies dice separately from the player's request.
export function changeContest(record, { type, actorId, index }, dice) {
  if (type === SharedAction.PROPOSE_ROLL) return startContest(record, actorId, index);

  const contest = record.contest;

  if (contest?.index !== index || !contest?.contenders.includes(actorId)) return false;

  const { round, consent, contenders } = contest;

  if (type === SharedAction.REROLL && round > 1) return resolveContest(record, dice);
  if (round !== 1) return false;
  if (type === "discuss") {
    delete record.contest;

    return true;
  }
  if (type !== SharedAction.AGREE_ROLL || consent.includes(actorId)) return false;
  consent.push(actorId);

  return consent.length < contenders.length || resolveContest(record, dice);
}

export function canChangeClaims(record, share, amounts) {
  for (const [index, amount] of amounts.entries()) {
    if (share.amounts[index] === amount) continue;
    if (record.contest?.index === index && record.contest.round > 1) return false;
    if (amount && record.awards.some((award) => award.index === index)) return false;
  }

  return true;
}
