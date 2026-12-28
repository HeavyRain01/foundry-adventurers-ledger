import { groupQuotes } from "../transactions/issuance/issuance-core.js";

/** One private notice per affected user, including recipients removed by the edit. */
export function scheduleNotices(previous, next, changes) {
  const before = groupQuotes(previous),
    after = next.cancelled ? [] : groupQuotes(next);
  const users = new Set([...before, ...after].map((pair) => pair.recipientId));
  const pending = [];

  for (const user of users) {
    const actors = (pairs) =>
      pairs
        .filter((pair) => pair.recipientId === user)
        .map((pair) => pair.actorName)
        .join(", ");

    const current = actors(after);

    pending.push({
      user,
      name: next.name,
      previous: actors(before),
      changes: current ? changes : [],
      current,
      cancelled: !!next.cancelled,
      next: next.timer?.label,
    });
  }

  return pending;
}
