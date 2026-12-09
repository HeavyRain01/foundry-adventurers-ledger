import { translate } from "./dialogs.js";

function recipientCard(card) {
  const names = [
    card.dataset.recipientName,
    ...Array.from(card.querySelectorAll("[data-recipient-sheet]"), (link) => link.textContent),
  ].map((name) => name.toLocaleLowerCase());
  return { card, names };
}

function updatePresence(card) {
  const online = Boolean(game.users.get(card.dataset.recipientUser)?.active);
  const presence = online ? "online" : "offline";
  for (const dot of card.querySelectorAll("[data-recipient-presence]")) {
    if (dot.dataset.recipientPresence === presence) continue;
    dot.dataset.recipientPresence = presence;
    dot.textContent = translate(online ? "Online" : "Offline");
  }
  return presence;
}

function previewLength(cards) {
  const rows = new Set();
  return cards.findIndex(({ card }) => rows.add(card.offsetTop).size > 2);
}

function filterRoster(picker, cards, search, toolbar) {
  const term = search.value.trim().toLocaleLowerCase();
  const status = toolbar.querySelector('[data-recipient-status][aria-pressed="true"]').dataset
    .recipientStatus;
  const eligible = cards.filter(({ card }) => {
    const presence = updatePresence(card);
    card.hidden = Boolean(status && presence !== status);
    return !card.hidden;
  });
  const limit = previewLength(eligible);
  const field = toolbar.querySelector("[data-recipient-search-field]");
  field.hidden = limit < 0 && !search.value;
  let count = 0;
  eligible.forEach(({ card, names }, index) => {
    card.hidden = term ? !names.some((name) => name.includes(term)) : limit >= 0 && index >= limit;
    if (!card.hidden) count++;
  });
  picker.querySelector("[data-no-pairs]").hidden = count > 0;
}

export function bindRecipientFilter(picker, toolbar) {
  const cards = Array.from(picker.querySelectorAll("[data-recipient-user]"), recipientCard);
  const search = toolbar.querySelector("[data-recipient-search]");
  const filter = () => filterRoster(picker, cards, search, toolbar);
  search.addEventListener("input", (event) => {
    event.stopPropagation();
    filter();
  });
  let width;
  const observer = new ResizeObserver(([entry]) => {
    if (entry.contentRect.width === width) return;
    width = entry.contentRect.width;
    if (width) filter();
  });
  observer.observe(picker);
  return filter;
}
