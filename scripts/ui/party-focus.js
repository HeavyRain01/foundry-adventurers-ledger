import { rememberSettlementDetails } from "./party-reset.js";

function allocation({ shares }) {
  return JSON.stringify(
    shares.map(({ actorId, recipientId, amounts, fixed }) => [
      actorId,
      recipientId,
      amounts,
      fixed ?? [],
    ]),
  );
}

function captureDraft({ preview, root }) {
  const inputs = Array.from(root.querySelectorAll("[data-share-amount],[data-share-slider]"));
  return { values: inputs.map((field) => field.value), index: inputs.indexOf(preview.input) };
}

function itemKey(field) {
  return [
    field.closest("[data-share-owner]").dataset.shareOwner,
    field.closest("[data-party-item]").dataset.partyItem,
  ].join(":");
}

// A different Actor can answer while a stack quantity is still being typed.
function stackDrafts(root) {
  const drafts = new Map();
  for (const field of root.querySelectorAll("[data-loot-amount]")) {
    if (field.value !== field.defaultValue)
      drafts.set(itemKey(field), { original: field.defaultValue, value: field.value });
  }
  return (next) => {
    for (const field of next.querySelectorAll("[data-loot-amount]")) {
      const draft = drafts.get(itemKey(field));
      if (draft && field.defaultValue === draft.original) field.value = draft.value;
    }
  };
}

export function rememberFocus(entry, record, local, accepted = false) {
  const { root, preview } = entry;
  const conflict =
    !accepted && !local && preview && allocation(record) !== allocation(entry.record);
  const editing = record.status === "pending" && !record.votes.includes(game.user.id);
  const draft = preview && !local && editing && !conflict && captureDraft(entry);
  const focus = focusTarget(root);
  const restoreDetails = rememberSettlementDetails(root);
  const scroll = rememberColumns(root);
  const restoreStacks = !local && !accepted && stackDrafts(root);
  return {
    conflict,
    restore(next) {
      if (draft) restoreDraft(next, draft);
      if (restoreStacks) restoreStacks(next);
      scroll(next);
      restoreDetails(next);
      focus(next);
    },
  };
}

export function rememberColumns(root) {
  const panel = root.querySelector("[data-party-scroll]");
  const position = panel?.scrollLeft ?? 0;
  const active = panel && document.activeElement === panel;
  return (next) => {
    const table = next.querySelector("[data-party-scroll]");
    if (!table) return;
    table.scrollLeft = position;
    if (active) table.focus({ preventScroll: true });
  };
}

function fallbackFocus(next, player) {
  const opener = Array.from(next.querySelectorAll("[data-shared-action=proxy]")).find(
    (button) => button.dataset.player === player,
  );
  return (
    next.querySelector("[data-shared-action=approveFor]") ??
    opener ??
    next.querySelector("[data-share-slider],[data-shared-action=withdrawVote]") ??
    next.querySelector("h2[tabindex]")
  );
}

const focusKeys = [
  "asActor",
  "managerView",
  "shareAmount",
  "shareSlider",
  "sharedAction",
  "itemChange",
  "lootChoice",
  "lootAmount",
  "lootStep",
  "rollLoot",
  "partyStep",
  "partyActor",
];
function focusTarget(root) {
  const active = document.activeElement;
  if (!root.contains(active) || active.hasAttribute("data-party-scroll")) return () => {};
  const log = active.closest("[data-loot-reset-log]");
  if (log)
    return (next) =>
      next
        .querySelector('[data-loot-reset-log="' + log.dataset.lootResetLog + '"] summary')
        ?.focus({ preventScroll: true });
  const rollCard = active.closest(".invoices-loot-roll-record");
  if (rollCard) return restoreRollFocus(rollCard);
  const owner = active.closest("[data-share-owner]")?.dataset.shareOwner;
  const player =
    active.dataset.player ?? root.querySelector("[data-shared-action=approveFor]")?.dataset.player;
  const item = active.closest("[data-party-item]")?.dataset;
  const match = focusKeys.find((key) => active.dataset[key] !== undefined);
  return (next) => {
    const target = Array.from(next.querySelectorAll("button,input")).find(
      (control) =>
        match &&
        control.dataset[match] === active.dataset[match] &&
        control.dataset.player === player &&
        control.closest("[data-share-owner]")?.dataset.shareOwner === owner &&
        control.closest("[data-party-item]")?.dataset.partyItem === item?.partyItem &&
        control.closest("[data-party-item]")?.dataset.lootCopy === item?.lootCopy &&
        !control.disabled,
    );
    (target ?? fallbackFocus(next, player))?.focus({ preventScroll: true });
  };
}
function restoreRollFocus(rollCard) {
  const action = rollCard.querySelector("[data-reset-index]")?.dataset;
  return (next) => {
    const target = Array.from(next.querySelectorAll("[data-reset-index]")).find(
      ({ dataset }) =>
        dataset.resetIndex === action?.resetIndex && dataset.resetCopy === action?.resetCopy,
    );
    const trigger = target?.closest("section").querySelector("[data-reset-roll]");
    (trigger ?? next.querySelector("h2"))?.focus({ preventScroll: true });
  };
}

function restoreDraft(next, { values, index }) {
  const fields = next.querySelectorAll("[data-share-amount],[data-share-slider]");
  if (!fields[index] || fields.length !== values.length) return;
  fields.forEach((field, position) => {
    field.value = values[position];
  });
  fields[index].dispatchEvent(new Event("input", { bubbles: true }));
}
