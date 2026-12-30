import { SharedAction } from "../../domains/transactions/shared/shared-options-core.js";
import { listboxCommand } from "../../input/native-controls.js";
import { lootPool } from "../../domains/transactions/shared/loot/party-loot-core.js";

export function bindLootResets({ root, app }) {
  let close;

  for (const trigger of root.querySelectorAll("[data-reset-roll],[data-reset-balance]")) {
    const panel = trigger.hasAttribute("data-reset-balance")
      ? root.querySelector("[data-balance-confirm]")
      : trigger.closest("section").querySelector("[data-reset-confirm]");
    const cancel = panel.querySelector("[data-reset-cancel]");
    const toggle = (open) => {
      panel.hidden = !open;
      trigger.setAttribute("aria-expanded", String(open));
      close = open ? () => toggle(false) : null;
      app.setPosition({ height: "auto" });
      (open ? cancel : trigger).focus();
    };

    trigger.onclick = () => {
      const open = panel.hidden;

      if (open) close?.();
      toggle(open);
    };
    cancel.onclick = () => toggle(false);
  }
  root.addEventListener("keydown", (event) => {
    if (!close || listboxCommand(event) !== "close") return;
    event.preventDefault();
    event.stopPropagation();
    close();
  });
}

export function refreshLoot(entry, record) {
  if (record.balanceRevision > entry.record.revision) {
    entry.queue = entry.queue?.filter((row) => !row.changes);
    if (entry.pending?.type === SharedAction.ADJUST) entry.pending = null;
  }

  const reset = record.lootResets?.at(-1);

  if (!reset || reset.revision <= entry.record.revision) return;
  if (entry.view.step !== "price") entry.view.step = "rewards";

  const { pending } = entry;

  if (pending && pending.revision < lootPool(record, pending)?.resetRevision) entry.pending = null;
  entry.queue = entry.queue?.filter(
    (row) => !(entry.record.revision < lootPool(record, row)?.resetRevision),
  );
}

export function restoreResetLog(root, before, record) {
  const last = record.lootResets?.at(-1);

  if (!last || last.revision <= before.revision || last.userId !== game.user.id) return;

  const log = root.querySelector('[data-loot-reset-log="' + last.revision + '"]');

  if (!log) return;
  log.open = true;
  log.querySelector("summary").focus();
}

// Keep each reset and the transfer list independent across live updates.
export function rememberSettlementDetails(root) {
  const collapsed = root.querySelector(".invoices-invoice-reminders:not([open])");
  const selector = ".invoices-settlement-history details";
  const open = new Set(
    Array.from(root.querySelectorAll(selector + "[open]"), (node) => node.dataset.lootResetLog),
  );

  return (next) => {
    if (collapsed) next.querySelector(".invoices-invoice-reminders")?.removeAttribute("open");
    for (const node of next.querySelectorAll(selector))
      if (open.has(node.dataset.lootResetLog)) node.open = true;
  };
}
