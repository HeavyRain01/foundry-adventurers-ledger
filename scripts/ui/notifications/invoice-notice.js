import { renderTemplate } from "../templates/registry.js";
import { observe, translate } from "../../infrastructure/foundry/client-messages.js";
import { renderDialogContent } from "../templates/dom.js";
import { previewWorkspacePage } from "../workspace/workspace-layout.js";

function noticeContext(invoices, actor, reminder) {
  const grouped = invoices.length > 1;

  if (reminder)
    return { grouped, heading: translate(grouped ? "PendingInvoices" : "IncomingReminder") };

  return {
    grouped,
    heading: grouped
      ? translate("NewInvoices", { count: invoices.length })
      : actor
        ? translate("NewInvoiceFor", { actor })
        : translate("NewInvoice"),
  };
}

function editing() {
  const focused = document.activeElement;

  return (
    focused?.matches("input,textarea,select,[contenteditable=true]") ||
    document.querySelector(
      ".invoices-workspace [data-manager-panel]:not([hidden]) :is([data-edited],[data-draft],[data-invoice-busy=true],[data-contribution-picker]:not([hidden]),[data-grant])",
    ) ||
    Array.from(document.querySelectorAll(".invoices-workspace [data-response-comment]")).some(
      (field) => field.value.trim(),
    )
  );
}

async function openNotice(target, current, { manager, reopen, shared }) {
  if (target.id) {
    await manager("pending");
    if (!current()) return false;
    if (target.shared) await shared.openById(target.id);
    else await reopen(target.id);

    const roots = document.querySelectorAll(
      '[data-manager-panel="pending"]:not([hidden]) [data-issued-id]',
    );

    return current() && Array.from(roots).some((root) => root.dataset.issuedId === target.id);
  }
  if (target.unavailable) ui.notifications.warn(translate("HistoryEntryUnavailable"));

  const app = await manager("pending");

  if (!current() || !app?.element) return false;

  const panel = await previewWorkspacePage(app.element, "pending");

  if (!current()) return false;
  panel?.focus();

  return !!panel;
}

export function whisperContent({ invoices, reminder }) {
  return renderTemplate("invoice-notice", noticeContext(invoices, undefined, reminder));
}

export function bindWhisper(element, ids, visit) {
  const button = element.querySelector("[data-notice-view]");

  if (button) button.onclick = () => observe(visit(ids));
}

function removeBanner(restore) {
  const banner = document.querySelector("[data-invoice-banner]");
  const focused = banner?.contains(document.activeElement);

  banner?.remove();
  if (focused && restore?.isConnected) restore.focus();
}

export function playerNotices(actions, playChime) {
  const pending = new Set();
  let restore;
  let includesReminder = false;
  let generation = 0;

  function dismiss() {
    generation++;
    removeBanner(restore);
    pending.clear();
    includesReminder = false;
  }

  async function notify({ invoices, open, actor, reminder }, visit, current) {
    playChime();
    if (open && !editing() && !pending.size && (await visit(invoices).catch(() => false))) return;
    if (!current()) return;
    if (!pending.size) restore = document.activeElement;
    invoices.forEach((invoiceId) => pending.add(invoiceId));
    includesReminder ||= reminder;

    const turn = ++generation;
    const ids = [...pending];
    const banner = await noticeBanner(ids, actor, includesReminder, dismiss, async () => {
      if ((await visit(ids)) && generation === turn) dismiss();
    });

    if (!current() || turn !== generation) return;

    const existing = document.querySelector("[data-invoice-banner]");

    if (existing) existing.replaceWith(banner);
    else document.body.append(banner);
  }

  return { notify, open: (target, current) => openNotice(target, current, actions) };
}

async function noticeBanner(ids, actor, reminder, dismiss, open) {
  const body = await renderDialogContent("invoice-notice", {
    ...noticeContext(ids, actor, reminder),
    banner: true,
  });
  const banner = body.firstElementChild;

  banner.querySelector("[data-notice-dismiss]").onclick = dismiss;
  banner.querySelector("[data-notice-view]").onclick = () => observe(open());

  return banner;
}
