import { SharedAction } from "../../domains/transactions/shared/shared-options-core.js";

// A row can outlive a failed request, or be replaced while another Actor responds.
const restores = new WeakMap();

function key(actorId, index, copy) {
  return [actorId, index, copy].join(":");
}

function lockChoice(row, intent) {
  const controls = Array.from(row.querySelectorAll("button,input"));
  const source = row.querySelector("[data-invoice-source]");
  const previous = controls.map((control) => [control, control.disabled, control.ariaPressed]);
  const choice = intent.amount ? "need" : "pass";
  const roll = intent.type === SharedAction.ROLL_LOOT;
  const target = row.querySelector(
    roll ? "[data-roll-loot]" : '[data-loot-choice="' + choice + '"]',
  );

  row.setAttribute("aria-busy", "true");
  if (row.contains(document.activeElement)) row.focus({ preventScroll: true });
  if (source) source.inert = true;
  for (const control of controls) {
    control.disabled = true;
    if (!roll && control.dataset.lootChoice) control.ariaPressed = String(control === target);
  }
  if (target) target.dataset.saving = "";
  restores.set(row, () => {
    row.removeAttribute("aria-busy");
    if (source) source.inert = false;
    if (target) delete target.dataset.saving;
    for (const [control, disabled, pressed] of previous) {
      control.disabled = disabled;
      if (pressed !== null) control.ariaPressed = pressed;
    }
    if (document.activeElement === row) target?.focus({ preventScroll: true });
    restores.delete(row);
  });
}

function lockActions(group) {
  const enabled = Array.from(group.querySelectorAll("button:enabled"));

  if (group.contains(document.activeElement)) group.focus({ preventScroll: true });
  group.setAttribute("aria-busy", "true");
  for (const button of enabled) button.disabled = true;
  restores.set(group, () => {
    group.removeAttribute("aria-busy");
    for (const button of enabled) button.disabled = false;
    restores.delete(group);
  });
}

export function paintSaving(entry) {
  const pending = new Map();
  const busy = new Set();

  for (const intent of [entry.pending, ...(entry.queue ?? []), ...(entry.rehearsals ?? [])]) {
    if (intent?.type !== SharedAction.CHOOSE_LOOT && intent?.type !== SharedAction.ROLL_LOOT)
      continue;
    busy.add(intent.actorId);
    for (const part of intent.choices ?? [intent])
      pending.set(key(intent.actorId, part.index, part.copy), part);
  }
  for (const group of entry.root.querySelectorAll("[data-loot-actions]")) {
    const actorId = group.closest("[data-share-owner]").dataset.shareOwner;

    if (!busy.has(actorId)) restores.get(group)?.();
    else if (!restores.has(group)) lockActions(group);
  }
  for (const row of entry.root.querySelectorAll("[data-party-item]")) {
    const actorId = row.closest("[data-share-owner]").dataset.shareOwner;
    const intent = pending.get(key(actorId, row.dataset.partyItem, row.dataset.lootCopy));

    if (!intent) restores.get(row)?.();
    else if (!restores.has(row)) lockChoice(row, intent);
  }
}

export function trackRehearsal(entry, intent, request) {
  if (![SharedAction.CHOOSE_LOOT, SharedAction.ROLL_LOOT].includes(intent.type)) return request;
  entry.rehearsals ??= new Set();
  entry.rehearsals.add(intent);
  paintSaving(entry);

  return request.finally(() => {
    entry.rehearsals.delete(intent);
    paintSaving(entry);
  });
}
