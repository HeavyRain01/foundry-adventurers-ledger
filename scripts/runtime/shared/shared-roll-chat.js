import { lootPool } from "../../domains/transactions/shared/loot/party-loot-core.js";
import { MODULE_ID } from "../../core/identity.js";
import { sharedLines } from "../../domains/transactions/shared/terms/shared-quote-core.js";
import { renderTemplate } from "../../ui/templates/registry.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";
import { lootLabel, uncontestedLabel } from "../../ui/shared/loot-results.js";

function summaryScores(record, round) {
  const scores = [...round.scores];

  for (const award of round.awards ?? []) {
    if (scores.some((row) => row.actorId === award.actorId)) continue;

    const earlier = record.rolls.find(
      (entry) =>
        entry.index === round.index && entry.awards?.some((row) => row.actorId === award.actorId),
    );
    const winner = earlier?.scores.find((row) => row.actorId === award.actorId);

    if (winner) scores.unshift(winner);
  }

  return scores;
}

function results(record, round) {
  const { scores, index, winner } = round;
  const high = Math.max(...scores.map((score) => score.score));
  const rows = summaryScores(record, round).map(({ actorId, score }) => ({
    name: record.shares.find((share) => share.actorId === actorId).actorName,
    score,
    leader: round.awards ? round.awards.some((award) => award.actorId === actorId) : score === high,
    won: round.awards
      ? round.awards.some((award) => award.actorId === actorId)
      : actorId === winner,
    amount: round.awards?.find((award) => award.actorId === actorId)?.amount,
  }));

  return {
    rows,
    label: lootLabel(sharedLines(record)[index], round.copy),
    round: round.round,
    tied: !winner,
    uncontested: uncontestedLabel(round, record.shares),
  };
}

// Individual rolls already have chat messages. Only legacy contests supply dice here.
export function postRoll(record, rolls) {
  return postCard(record, rolls);
}

export function postLootReset(record, reset) {
  return postCard(record, [], reset);
}

async function postCard(record, rolls, reset) {
  try {
    const card = reset
      ? { reset: true, label: lootLabel(sharedLines(record)[reset.index], reset.copy) }
      : results(record, record.rolls.at(-1));
    const flavor = await renderTemplate("loot-chat", card);
    const message = await foundry.documents.ChatMessage.create({
      flavor,
      rolls,
      author: game.user.id,
      whisper: audience(record),
      flags: {
        [MODULE_ID]: reset ? { lootReset: reset.revision } : { lootRound: record.rolls.length },
      },
    });

    if (message) return;
  } catch (error) {
    console.warn(MODULE_ID, error);
  }
  ui.notifications.warn(translate(reset ? "Split.ResetChatFailed" : "Split.ChatFailed"));
}

function audience(record) {
  const users = new Set(record.shares.map((row) => row.recipientId));

  for (const user of game.users) if (user.isGM) users.add(user.id);

  return [...users];
}

export async function playerDie(record, action) {
  const { index, actorId } = action;
  const actor = record.shares.find((row) => row.actorId === actorId);
  const pool = lootPool(record, action);
  const roll = await new foundry.dice.Roll("1d100").evaluate();
  const flavor = await renderTemplate("loot-die", {
    actor: actor.actorName,
    label: lootLabel(sharedLines(record)[index], pool.rolling.copy),
    round: pool.rolling.round,
    proxy: game.user.isGM && game.users.get(actor.recipientId)?.name,
  });

  return { author: game.user.id, flavor, rolls: [roll], whisper: audience(record) };
}

// The message author is checked by the response adapter. Ignore numbers supplied in action fields.
export function observedDie(message) {
  const [roll] = message.rolls ?? [];

  if (message.rolls?.length !== 1 || roll.formula !== "1d100" || roll.terms.length !== 1) return;

  const [die] = roll.terms;

  if (die.faces !== 100 || die.number !== 1 || die.results.length !== 1 || die.modifiers?.length)
    return;

  const [rolled] = die.results;

  if (rolled.active && rolled.result === roll.total) return rolled.result;
}
