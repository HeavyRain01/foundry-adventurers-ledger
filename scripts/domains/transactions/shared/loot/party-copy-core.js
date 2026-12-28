// A copy has its own score sheet. A tie only restricts the current copy.
function grant(rolling, actorId, amount) {
  const prior = rolling.winners.find((entry) => entry.actorId === actorId);

  if (prior) prior.amount += amount;
  else rolling.winners.push({ actorId, amount });
  rolling.remaining -= amount;
}

function nextCopy(pool, winner) {
  const { rolling, answers } = pool;

  grant(rolling, winner, 1);
  if (!rolling.remaining) return;

  const won = new Map(rolling.winners.map((entry) => [entry.actorId, entry.amount]));

  rolling.entries = answers
    .filter(({ actorId, amount }) => amount > (won.get(actorId) ?? 0))
    .map(({ actorId }) => ({ actorId }));
  if (rolling.entries.length === 1) {
    const [{ actorId }] = rolling.entries;
    const amount = rolling.remaining;

    grant(rolling, actorId, amount);

    return { actorId, amount };
  }
  rolling.copy++;
  rolling.round = 1;
}

export function resolveCopy(record, pool, scores) {
  const { index, rolling } = pool;
  const { copy, round } = rolling;
  const high = Math.max(...scores.map((entry) => entry.score));
  const leaders = scores.filter((entry) => entry.score === high);
  const winner = leaders.length === 1 ? leaders[0].actorId : null;
  const outcome = {
    index,
    copy,
    round,
    scores,
    winner,
    awards: winner ? [{ index, actorId: winner, amount: 1 }] : [],
  };

  if (winner) {
    const uncontested = nextCopy(pool, winner);

    if (uncontested) outcome.uncontested = uncontested;
  } else {
    rolling.round++;
    rolling.entries = leaders.map(({ actorId }) => ({ actorId }));
  }
  rolling.ticket = record.revision + 1;
  record.rolls.push({ ...outcome, remaining: rolling.remaining });
}
