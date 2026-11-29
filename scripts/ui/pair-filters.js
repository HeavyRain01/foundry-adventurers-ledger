import { renderDialogContent } from "./templates/dom.js";

function filterOptions(rows, idKey, nameKey, collection) {
  const entries = new Map(rows.map((row) => [row[idKey], row[nameKey]]));
  return [...entries]
    .map(([documentId, name]) => ({
      id: documentId,
      name: collection.get(documentId)?.name ?? name,
    }))
    .sort((first, second) => first.name.localeCompare(second.name));
}

export async function bindPairFilters(element, rows, includePair = () => true) {
  const target = element.querySelector("[data-pair-filters]");
  const actors = filterOptions(rows, "actorId", "actorName", game.actors);
  const recipients = filterOptions(rows, "recipientId", "recipientName", game.users);
  target.replaceChildren(await renderDialogContent("pair-filters", { actors, recipients }));
  const [actor, recipient, presence] = target.querySelectorAll("select");
  function apply() {
    let visible = 0;
    for (const row of element.querySelectorAll("[data-pair-actor]")) {
      const { pairActor, pairRecipient } = row.dataset;
      const state = game.users.get(pairRecipient)?.active ? "online" : "offline";
      row.hidden = Boolean(
        !includePair(pairActor, pairRecipient) ||
          (actor.value && actor.value !== pairActor) ||
          (recipient.value && recipient.value !== pairRecipient) ||
          (presence.value && presence.value !== state),
      );
      if (!row.hidden) visible++;
    }
    element.querySelector("[data-no-pairs]").hidden = visible > 0;
  }
  target.addEventListener("change", apply);
  apply();
  return apply;
}
