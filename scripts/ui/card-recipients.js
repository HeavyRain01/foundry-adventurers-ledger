import { documentEntity } from "./history-record.js";

export function cardRecipients(recipients, undelivered = []) {
  const roster = recipients.concat(undelivered);
  return {
    actors: recipients.slice(0, 2).map((pair) => {
      const shared = roster.some(
        (other) => other.actorId === pair.actorId && other.recipientId !== pair.recipientId,
      );
      return documentEntity(
        game.actors.get(pair.actorId),
        shared ? pair.actorName + " · " + pair.recipientName : pair.actorName,
      );
    }),
    additional: Math.max(0, recipients.length - 2),
  };
}
