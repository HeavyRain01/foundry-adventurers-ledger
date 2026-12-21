import { nextEdit, queueLoot, queueShare } from "./party-queue.js";
import {
  submissionValid,
  appliedLoot,
  failedRequest,
  sendIntent,
  showProblem,
} from "./party-submission.js";
import { bindParty } from "./party-controls.js";
import { bindLootResets, refreshLoot, restoreResetLog } from "./party-reset.js";
import { rememberFocus } from "./party-focus.js";
import { localEdit, bindDrafts, restoreDrafts } from "./shared-drafts.js";
import { MODULE_ID } from "../core/identity.js";
import { sharedContext, sharedText } from "./shared-context.js";
import { sharedAction } from "./shared-actions.js";
import { openSharedReminder } from "./shared-reminder.js";
import { dialog, observe, translate } from "./dialogs.js";
import { renderDialogContent } from "./templates/dom.js";

function restoreReminderFocus(root) {
  (root.querySelector('[data-shared-action="remind"]') ?? root.querySelector("h2"))?.focus();
}

async function submit(entry, button, actions) {
  if (entry.busy) return;
  const { record, root, app } = entry;
  if (button.dataset.sharedAction === "remind")
    return openSharedReminder(record, actions, () => restoreReminderFocus(entry.root));
  if (
    ["approve", "finalize"].includes(button.dataset.sharedAction) &&
    root.querySelector("[data-edited]")
  )
    return showProblem(root, "AvoidDraft");
  const intent = await sharedAction(record, button);
  if (!intent) return;
  if (!root.isConnected) return showProblem(entry.root, "Stale");
  const { type, fields } = intent;
  if (type === "copy") {
    await app.close();
    return actions.copy(record);
  }
  if (!submissionValid(record, root, type, fields)) return;
  entry.busy = true;
  root.inert = true;
  try {
    await sendIntent(entry, record, actions, type, fields);
  } finally {
    entry.busy = false;
    root.inert = false;
  }
}

function bind(entry, actions) {
  const { root } = entry;
  root.onclick = (event) => {
    const button = event.target.closest("[data-shared-action]");
    if (button && !localEdit(entry, button)) observe(submit(entry, button, actions));
  };
  if (!root.matches(".invoices-party-invoice")) return bindDrafts(entry);
  bindLootResets(entry);
  const publish = async (type, fields) => {
    if (entry.pending && ["adjust", "rollLoot", "chooseLoot"].includes(entry.pending.type)) {
      if (type === "adjust") return queueShare(entry, fields);
      if (type === "rollLoot" || type === "chooseLoot") return queueLoot(entry, type, fields);
    }
    return sendIntent(entry, entry.record, actions, type, fields);
  };
  bindParty(entry, publish, () => refreshEntry(entry, entry.record, actions, true), root.onclick);
}

function updateView(entry, record) {
  delete entry.view.proxy;
  refreshLoot(entry, record);
  entry.view.lastEdit =
    record.responseId && record.responseId === entry.pending?.requestId
      ? entry.pending.actorId
      : null;
}
async function refreshEntry(entry, record, actions, local = false) {
  if (!local && record.revision <= entry.record.revision) return;
  const before = entry.record;
  if (!local) updateView(entry, record);
  const display = sharedContext(record, game.user, entry.view);
  const body = await renderDialogContent("shared-window", display);
  if (
    !entry.root?.isConnected ||
    (local ? before !== entry.record : record.revision <= entry.record.revision)
  )
    return;
  renderUpdate(entry, record, actions, local, body, before);
}
function renderUpdate(entry, record, actions, local, body, before) {
  const pending = entry.pending;
  const accepted =
    pending &&
    ((record.responseId === pending.requestId && !record.rejected) || appliedLoot(record, pending));
  const waiting =
    !local &&
    pending &&
    !accepted &&
    record.responseId !== pending.requestId &&
    ["chooseLoot", "rollLoot"].includes(pending.type) &&
    record.status === "pending";
  if (!local && !waiting && nextEdit(entry, record, actions, accepted)) return;
  if (!local && !waiting) entry.pending = null;
  const { restore, conflict } = rememberFocus(entry, record, local, accepted);
  const old = entry.root;
  const active = document.activeElement;
  const root = body.firstElementChild;
  if (record.rolls.length > before.rolls.length) root.dataset.reveal = "";
  replaceRoot(entry, root, record, actions);
  if (record.version === 2) restore(root);
  else restoreDrafts(old, root, accepted ? pending.actorId : null, active);
  if (conflict) showProblem(root, "Stale");
  if (!local && !waiting && pending && !accepted) {
    if (record.responseId === pending.requestId) failedRequest(entry, pending.type);
    else showProblem(root, "Stale");
  }

  entry.app.setPosition({ height: "auto" });
  restoreResetLog(root, before, record);
}

function replaceRoot(entry, root, record, actions) {
  // Removing a focused number field can fire change. Only user edits may submit a draft.
  entry.preview = null;
  entry.root.replaceWith(root);
  Object.assign(entry, { root, record });
  bind(entry, actions);
}
function createEntry(windows, record) {
  const entry = { record, view: {} };
  windows.set(record.id, entry);
  return entry;
}
function sharedWidth(record) {
  return Math.min(window.innerWidth, game.user.isGM && record.version === 1 ? 828 : 594);
}
function showWindow(record, windows, actions, opener) {
  const entry = createEntry(windows, record);
  entry.opener = opener;
  return dialog(
    "shared-window",
    sharedText("Title"),
    sharedContext(record),
    [{ action: "close", label: translate("Close"), callback: (event, button, app) => app.close() }],
    {
      id: MODULE_ID + "-shared-" + record.id,
      classes: ["invoices-dialog", "invoices-editor-dialog", "invoices-shared"],
      position: { width: sharedWidth(record) },
      form: { closeOnSubmit: false },
      render: (event, app) => {
        Object.assign(entry, { app, root: app.element.querySelector("[data-shared-root]") });
        bind(entry, actions);
        entry.root.querySelector("h2")?.focus({ preventScroll: true });
        if (entry.next) observe(refreshEntry(entry, entry.next, actions));
      },
      close: () => {
        windows.delete(record.id);
        if (typeof entry.opener === "function") entry.opener();
        else if (entry.opener?.isConnected) entry.opener.focus();
      },
    },
  ).catch((error) => {
    windows.delete(record.id);
    throw error;
  });
}

function notificationCount(record) {
  const reminders = (record.notices ?? []).filter((note) =>
    note.targets.some((target) => target.recipientId === game.user.id),
  );
  return reminders.length + (record.lootResets?.length ?? 0);
}
export function sharedWindows(actions) {
  const windows = new Map();
  const notified = new Map();
  function open(record, opener) {
    const current = windows.get(record.id);
    if (!current) return showWindow(record, windows, actions, opener);
    if (opener) {
      current.opener = opener;
      current.app?.bringToFront();
      current.root?.querySelector("h2")?.focus({ preventScroll: true });
    }
    if (current.root) return refreshEntry(current, record, actions);
    current.next = record;
  }
  async function refresh(record, initial = false) {
    const unread = notificationCount(record);
    const previous = notified.get(record.id);
    notified.set(record.id, unread);
    if (windows.has(record.id)) return open(record);
    if (
      !game.user.isGM &&
      record.status === "pending" &&
      (initial || previous === undefined || unread > previous)
    )
      return open(record);
  }
  return { open, refresh };
}
