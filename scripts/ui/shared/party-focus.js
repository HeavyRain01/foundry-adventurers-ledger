import {
  SharedStatus,
  SharedAction,
} from "../../domains/transactions/shared/shared-options-core.js";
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
  const inputs = Array.from(
    root.querySelectorAll("[data-share-amount],[data-share-slider],[data-coin-part]"),
  );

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
  const reset = record.balanceRevision > entry.record.revision;
  const conflict =
    !accepted && !local && preview && (reset || allocation(record) !== allocation(entry.record));
  const editing = record.status === SharedStatus.PENDING && !record.votes.includes(game.user.id);
  const draft = preview && !local && editing && !conflict && captureDraft(entry);
  const switched = !!record.autoBalance !== !!entry.record.autoBalance;
  const focus =
    switched && root.querySelector("[data-shared-action=setAutoBalance]")
      ? (next) =>
          next.querySelector("[data-shared-action=setAutoBalance]")?.focus({ preventScroll: true })
      : focusTarget(root, reset, accepted && editing);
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
  return (
    next.querySelector("[data-shared-action=approveFor]:enabled") ??
    next.querySelector("[data-proxy-cancel]") ??
    (player ? next.querySelector("[data-approvals]") : null) ??
    next.querySelector("[data-share-slider]:enabled,[data-shared-action=withdrawVote]") ??
    next.querySelector("h2[tabindex]")
  );
}

const focusKeys = [
  "approvals",
  "asActor",
  "managerView",
  "coinPart",
  "shareAmount",
  "shareSlider",
  SharedAction.RESET_BALANCE,
  "sharedAction",
  "itemChange",
  "lootChoice",
  "lootAll",
  "lootActions",
  "lootAmount",
  "lootStep",
  SharedAction.ROLL_LOOT,
  "partyStep",
  "partyActor",
];

function focusTarget(root, reset, resumed) {
  if (resumed && root.querySelector("[data-locked-offers]"))
    return (next) => next.querySelector("[data-share-amount]:enabled")?.focus();

  // Submitting makes the old root inert, so the confirmation can lose focus before repaint.
  if (reset && root.querySelector("[data-balance-confirm]:not([hidden])"))
    return (next) => next.querySelector("[data-reset-balance]")?.focus({ preventScroll: true });

  const active = document.activeElement;

  if (!root.contains(active) || active.hasAttribute("data-party-scroll")) return () => {};
  if (active.matches(".invoices-invoice-reminders summary"))
    return (next) =>
      next.querySelector(".invoices-invoice-reminders summary")?.focus({ preventScroll: true });

  const log = active.closest("[data-loot-reset-log]");

  if (log)
    return (next) =>
      next
        .querySelector('[data-loot-reset-log="' + log.dataset.lootResetLog + '"] summary')
        ?.focus({ preventScroll: true });
  if (active.closest("[data-balance-confirm]"))
    return (next) => next.querySelector("[data-reset-balance]")?.focus({ preventScroll: true });

  const rollCard = active.closest(".invoices-loot-roll-record");

  if (rollCard) return restoreRollFocus(rollCard);

  return restoreControl(root, active.querySelector("[data-saving]") ?? active);
}

function restoreControl(root, active) {
  const owner = active.closest("[data-share-owner]")?.dataset.shareOwner;
  const player =
    active.dataset.player ?? root.querySelector("[data-shared-action=approveFor]")?.dataset.player;
  const item = active.closest("[data-party-item]")?.dataset;
  const match = focusKeys.find((key) => active.dataset[key] !== undefined);

  return (next) => {
    const target = Array.from(next.querySelectorAll("button,input,[data-loot-actions]")).find(
      (control) =>
        match &&
        !control.closest("[hidden]") &&
        control.dataset[match] === active.dataset[match] &&
        control.dataset.coinPart === active.dataset.coinPart &&
        control.closest("[data-share-coin]")?.dataset.shareCoin ===
          active.closest("[data-share-coin]")?.dataset.shareCoin &&
        control.dataset.player === player &&
        control.closest("[data-share-owner]")?.dataset.shareOwner === owner &&
        control.closest("[data-party-item]")?.dataset.partyItem === item?.partyItem &&
        control.closest("[data-party-item]")?.dataset.lootCopy === item?.lootCopy &&
        (!control.disabled || control.hasAttribute("data-saving")),
    );
    const focus = target?.disabled ? target.closest("[data-party-item]") : target;

    (focus ?? fallbackFocus(next, player))?.focus({ preventScroll: true });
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
  const fields = next.querySelectorAll("[data-share-amount],[data-share-slider],[data-coin-part]");

  if (!fields[index] || fields.length !== values.length) return;
  fields.forEach((field, position) => {
    field.value = values[position];
  });
  fields[index].dispatchEvent(new Event("input", { bubbles: true }));
}
