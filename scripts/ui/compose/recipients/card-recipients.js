import { documentEntity } from "../../history/history-references.js";

export function actorPortrait(actor) {
  return (actor?.visible && actor.img) || "icons/svg/mystery-man.svg";
}

export function cardRecipients(recipients, undelivered = [], portraits = false) {
  const roster = recipients.concat(undelivered);

  return {
    actors: recipients.slice(0, 2).map((pair) => {
      const shared = roster.some(
        (other) => other.actorId === pair.actorId && other.recipientId !== pair.recipientId,
      );
      const actor = game.actors.get(pair.actorId);

      return documentEntity(
        actor,
        shared ? pair.actorName + " · " + pair.recipientName : pair.actorName,
        portraits && actorPortrait(actor),
      );
    }),
    additional: Math.max(0, recipients.length - 2),
  };
}
