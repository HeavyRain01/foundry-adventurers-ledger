import { pendingInvoices } from "../invoices/pending-core.js";
import { translate } from "./dialogs.js";
import { previewWorkspacePage } from "./workspace-layout.js";

function paintCount(count) {
  for (const badge of document.querySelectorAll("[data-pending-count]")) {
    const button = badge.closest("button");
    const launcher = button.hasAttribute("data-invoice-manager");
    badge.hidden = !count;
    badge.textContent = count > 99 ? "99+" : String(count);
    const label = count
      ? translate(launcher ? "PendingLauncher" : "PendingDestination", { count })
      : translate(launcher ? "Manager" : "PendingNavigation");
    button.title = label;
    if (launcher) button.dataset.tooltip = label;
    button.setAttribute("aria-label", label);
  }
}

export function playerLauncher(list, manager) {
  let generation = 0;
  async function refresh() {
    const current = ++generation;
    const count = game.user.isGM ? 0 : pendingInvoices(await list(), game.user.id).length;
    if (generation === current) paintCount(count);
    return count;
  }
  async function open() {
    const ledger = await manager("pending");
    if (!ledger?.element || game.user.isGM) return;
    await refresh();
    const panel = await previewWorkspacePage(ledger.element, "pending");
    panel?.focus();
  }
  return { refresh, open };
}
