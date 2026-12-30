import { SharedAction } from "../../domains/transactions/shared/shared-options-core.js";
import { bindWallet } from "../currencies/wallet-payment.js";
import { paintSaving } from "./party-saving.js";
import { preview, progress } from "./party-input.js";
import { lootAction } from "./party-queue.js";
import { chooseRecipient } from "./party-management.js";
import {
  listboxCommand,
  separatorCommand,
  preserveNativeNavigation,
  preserveRadioNavigation,
} from "../../input/native-controls.js";
import { bindInvoiceSources } from "../individual/invoice-sources.js";
import { observe } from "../../infrastructure/foundry/client-messages.js";

function commit(entry, submit) {
  const draft = entry.preview;

  if (!draft || !draft.valid || entry.busy) return;
  entry.preview = null;
  if (draft.changed)
    observe(submit(SharedAction.ADJUST, { actorId: draft.actorId, changes: draft.changes }));
}

export function scrollColumns(event) {
  const panel = event.target;

  if (!panel.matches("[data-party-scroll]") || event.altKey || event.metaKey || event.ctrlKey)
    return false;

  const command = separatorCommand(event);
  const width = panel.querySelector("tbody td")?.offsetWidth;

  if (!width || panel.scrollWidth <= panel.clientWidth) return false;

  const moves = {
    decrease: -width,
    increase: width,
    minimum: -panel.scrollWidth,
    maximum: panel.scrollWidth,
  };

  if (!moves[command]) return false;
  event.preventDefault();
  event.stopPropagation();
  panel.scrollLeft += moves[command];

  return true;
}

function bindEditing(entry, submit, paint) {
  const { root } = entry;

  root.addEventListener("wheel", scrollPastSlider, { capture: true, passive: true });
  root.oninput = (event) => {
    if (!event.target.matches("[data-share-slider],[data-share-amount],[data-coin-part]")) return;
    preview(entry, event.target);
  };
  root.onchange = (event) => {
    if (event.type === "change" && event.target.matches("[data-as-actor],[data-manager-view]")) {
      observe(chooseRecipient(entry, event.target.dataset.asActor ?? null, paint));
    } else if (entry.preview?.input === event.target) commit(entry, submit);
  };
  // A draft restored after a reminder has a programmatic value, so Tab can omit change.
  root.addEventListener("focusout", root.onchange);
  root.onkeydown = (event) => editKey(event, entry, submit, paint);
}

function editKey(event, entry, submit, paint) {
  if (scrollColumns(event)) return;
  if (entry.view.proxy && listboxCommand(event) === "close") {
    event.preventDefault();
    event.stopPropagation();
    entry.root.querySelector("[data-proxy-cancel]")?.click();

    return;
  }
  if (!event.target.matches("[data-share-slider],[data-share-amount],[data-coin-part]")) return;

  const command = listboxCommand(event);

  if (!["close", "accept"].includes(command)) return;
  event.preventDefault();
  event.stopPropagation();
  if (command === "close") {
    entry.preview = null;
    observe(paint());
  } else commit(entry, submit);
}

function stepQuantity(button) {
  const field = button.parentElement.querySelector("[data-loot-amount]");

  field.stepUp(Number(button.dataset.lootStep));
  field.dispatchEvent(new Event("input", { bubbles: true }));
}

function itemChange(entry, button, submit) {
  const actorId = button.closest("[data-share-owner]").dataset.shareOwner;
  const index = Number(button.closest("[data-party-item]").dataset.partyItem);
  const row = entry.record.shares.find((share) => share.actorId === actorId);
  const amount = row.amounts[index] + Number(button.dataset.itemChange);

  return submit(SharedAction.ADJUST, { actorId, changes: [{ index, amount }] });
}

export function showPartyDocument(button, view = {}) {
  const { partyActor, partyJournal } = button.dataset;
  const doc = partyActor ? game.actors.get(partyActor) : game.journal.get(partyJournal);

  if (
    !doc?.sheet ||
    !(partyActor
      ? doc.visible
      : doc.testUserPermission(game.users.get(view.actingFor) ?? game.user, "OBSERVER"))
  ) {
    const label = button.parentElement;

    button.replaceWith(...button.childNodes);
    label.tabIndex = -1;
    label.focus();

    return;
  }
  doc.sheet.addEventListener?.("close", () => button.focus(), { once: true });
  observe(doc.sheet.render({ force: true }));
}

function navigate(entry, button, paint) {
  const { dataset: fields } = button;

  if (fields.partyStep) {
    entry.view.step = fields.partyStep;
    delete entry.view.proxy;
  } else if (fields.sharedAction === "proxy") entry.view.proxy = fields.player;
  else if (fields.proxyCancel !== undefined) delete entry.view.proxy;
  else return false;
  observe(paint());

  return true;
}

function prepareSliders(root) {
  preserveNativeNavigation(root);
  for (const slider of root.querySelectorAll("[data-share-slider]")) {
    progress(slider);
    preserveRadioNavigation(slider);
  }
}

export function bindParty(entry, submit, paint, original) {
  const { root } = entry;

  bindInvoiceSources(root, entry.view.actingFor ?? game.user.id);
  bindEditing(entry, submit, paint);
  prepareSliders(root);
  bindApprovals(root);
  bindWallet(root, entry.view);
  paintSaving(entry);
  root.onclick = (event) => {
    const button = event.target.closest("button");

    if (!button || button.disabled || entry.busy) return;

    const fields = button.dataset;

    if (fields.partyJournal || fields.partyActor) return showPartyDocument(button, entry.view);
    if (fields.partyDone !== undefined) return observe(entry.app.close());
    if (navigate(entry, button, paint)) return;
    if (entry.preview) return;
    if (fields.lootAll || fields.lootChoice || fields.rollLoot)
      return observe(Promise.resolve(lootAction(button, submit, entry.record)));
    if (entry.pending) return;
    if (fields.lootStep) return stepQuantity(button);
    if (fields.itemChange) return observe(itemChange(entry, button, submit));
    if (fields.player) return observe(submit(fields.sharedAction, { recipientId: fields.player }));
    if (fields.sharedAction === "withdrawClaim") {
      const actorId = button.closest("[data-share-owner]").dataset.shareOwner;
      const index = Number(button.closest("[data-contest]").dataset.contest);

      return observe(submit(SharedAction.ADJUST, { actorId, changes: [{ index, amount: 0 }] }));
    }
    original(event);
  };
}

function bindApprovals(root) {
  const trigger = root.querySelector("[data-approvals]");

  if (!trigger) return;

  const group = trigger.parentElement;
  const panel = group.querySelector("[data-approval-list]");

  function toggle(open) {
    panel.hidden = !open;
    trigger.setAttribute("aria-expanded", String(open));
    if (!open) return;
    panel.style.setProperty("--anchor", trigger.offsetLeft + "px");
    panel.querySelector("button:enabled")?.focus({ preventScroll: true });
  }

  trigger.onclick = () => toggle(panel.hidden);
  group.onfocusout = (event) => {
    if (!group.contains(event.relatedTarget)) toggle(false);
  };
  group.onkeydown = (event) => {
    if (panel.hidden || listboxCommand(event) !== "close") return;
    event.preventDefault();
    event.stopPropagation();
    toggle(false);
    trigger.focus({ preventScroll: true });
  };
}

function scrollPastSlider(event) {
  if (event.target.matches("[data-share-slider]:not(:focus)")) event.stopPropagation();
}
