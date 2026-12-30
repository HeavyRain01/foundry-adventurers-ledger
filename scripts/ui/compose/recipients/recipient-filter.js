import { translate } from "../../../infrastructure/foundry/client-messages.js";

function recipientCard(card) {
  const choices = Array.from(card.querySelectorAll(".invoices-recipient-choice"), (row) => ({
    row,
    input: row.querySelector("[data-recipient-pair]"),
    name: row.querySelector("[data-recipient-sheet]").textContent.toLocaleLowerCase(),
  }));

  return { card, choices, player: card.dataset.recipientName.toLocaleLowerCase() };
}

function visibleRecipients(cards, status, only) {
  return cards.filter(({ card, choices }) => {
    const presence = updatePresence(card);
    const more = card.querySelector("[data-recipient-more]");

    if (more) more.hidden = only;
    for (const { row, input } of choices)
      row.hidden = only ? !input.checked : row.hasAttribute("data-roster-overflow");
    card.hidden = Boolean(status && presence !== status) || !choices.some(({ row }) => !row.hidden);

    return !card.hidden;
  });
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
  const only = toolbar.querySelector("[data-selected-only]").checked;
  const eligible = visibleRecipients(cards, status, only);
  const limit = only ? -1 : previewLength(eligible);
  const field = toolbar.querySelector("[data-recipient-search-field]");

  field.hidden = limit < 0 && !search.value;

  let count = 0;

  eligible.forEach(({ card, player, choices }, index) => {
    const match =
      player.includes(term) ||
      choices.some(({ input, name }) => (!only || input.checked) && name.includes(term));

    card.hidden = term ? !match : limit >= 0 && index >= limit;
    if (!card.hidden) count++;
  });

  const empty = only && !picker.querySelector("[data-recipient-pair]:checked");

  picker.querySelector("[data-selection-empty]").hidden = !empty;
  picker.querySelector("[data-no-pairs]").hidden = empty || count > 0;
}

export function bindRecipientFilter(picker, toolbar) {
  const cards = Array.from(picker.querySelectorAll("[data-recipient-user]"), recipientCard);
  const search = toolbar.querySelector("[data-recipient-search]");
  const filter = () => filterRoster(picker, cards, search, toolbar);
  const only = toolbar.querySelector("[data-selected-only]");

  only.addEventListener("change", filter);
  picker.addEventListener("change", ({ target }) => {
    if (!only.checked || !target.matches("[data-recipient-pair]")) return;
    if (!target.checked && target === document.activeElement) only.focus();
    filter();
  });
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
