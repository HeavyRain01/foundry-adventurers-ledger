import {
  SharedStatus,
  SharedAction,
} from "../../domains/transactions/shared/shared-options-core.js";
import { SHARED_REMINDER } from "../../domains/notifications/notification-options-core.js";
import { currentLootAction } from "../../domains/transactions/shared/loot/party-choices-core.js";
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
import { MODULE_ID } from "../../core/identity.js";
import { sharedContext } from "./shared-context.js";
import { sharedAction } from "./shared-actions.js";
import { openSharedReminder } from "../notifications/shared-reminder.js";
import { invoicePane } from "../individual/invoice-pane.js";
import { observe } from "../../infrastructure/foundry/client-messages.js";
import { renderDialogContent } from "../templates/dom.js";

function restoreReminderFocus(root) {
  (root.querySelector('[data-shared-action="remind"]') ?? root.querySelector("h2"))?.focus();
}

async function submit(entry, button, actions) {
  if (entry.busy) return;

  const { record, root, app } = entry;

  if (button.dataset.sharedAction === SHARED_REMINDER)
    return openSharedReminder(record, actions, () => restoreReminderFocus(entry.root));
  if (
    [SharedAction.APPROVE, SharedAction.FINALIZE].includes(button.dataset.sharedAction) &&
    root.querySelector("[data-edited]")
  )
    return showProblem(root, "AvoidDraft");

  const intent = await sharedAction(record, button, entry.view.scheduleCalendar);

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
    if (
      entry.pending &&
      [SharedAction.ADJUST, SharedAction.ROLL_LOOT, SharedAction.CHOOSE_LOOT].includes(
        entry.pending.type,
      )
    ) {
      if (type === SharedAction.ADJUST) return queueShare(entry, fields);
      if (type === SharedAction.ROLL_LOOT || type === SharedAction.CHOOSE_LOOT)
        return queueLoot(entry, type, fields);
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
    !entry.app.rendered ||
    (local ? before !== entry.record : record.revision <= entry.record.revision)
  )
    return;
  renderUpdate(entry, record, actions, local, body, before);
}

function responseState(pending, record, local) {
  const accepted =
    pending &&
    ((record.responseId === pending.requestId && !record.rejected) || appliedLoot(record, pending));
  const waiting =
    !local &&
    pending &&
    !accepted &&
    record.responseId !== pending.requestId &&
    [SharedAction.CHOOSE_LOOT, SharedAction.ROLL_LOOT].includes(pending.type) &&
    record.status === SharedStatus.PENDING &&
    (!pending.choices || currentLootAction(record, pending));

  return { accepted, waiting };
}

function renderUpdate(entry, record, actions, local, body, before) {
  const pending =
    entry.pending ?? (!local && record.status === SharedStatus.PENDING && entry.expiredApproval);

  if (!local) delete entry.expiredApproval;

  const { accepted, waiting } = responseState(pending, record, local);

  if (!local && !waiting) {
    if (!nextEdit(entry, record, actions, accepted)) entry.pending = null;
    else if (pending.type === SharedAction.ADJUST && entry.pending?.type === SharedAction.ADJUST)
      return;
  }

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

function createEntry(windows, record, scheduleCalendar) {
  const entry = { record, view: { scheduleCalendar } };

  windows.set(record.id, entry);

  return entry;
}

function showWindow(record, windows, actions, opener, scheduleCalendar) {
  const entry = createEntry(windows, record, scheduleCalendar);

  entry.opener = opener;

  return invoicePane(
    "shared-window",
    { ...sharedContext(record, game.user, entry.view), id: record.id },
    {
      id: MODULE_ID + "-shared-" + record.id,
      classes: ["invoices-shared"],
      source: opener,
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

export function sharedWindows(actions, scheduleCalendar) {
  const windows = new Map();

  async function open(record, opener, foreground = true) {
    const current = windows.get(record.id);

    if (!current) return showWindow(record, windows, actions, opener, scheduleCalendar);
    if (foreground) {
      current.opener = opener;
      await current.app?.bringToFront(opener);
      current.root?.querySelector("h2")?.focus({ preventScroll: true });
    }
    if (current.root) return refreshEntry(current, record, actions);
    current.next = record;
  }

  async function refresh(record) {
    if (windows.has(record.id)) return open(record, undefined, false);
  }

  return { open, refresh };
}
