import { cancelsEdit } from "../../input/native-controls.js";

function toggle(entry, owner, editing) {
  const input = owner.querySelector("[data-share-amount]");

  owner.toggleAttribute("data-editing", editing);
  entry.root.querySelector("[data-shared-error]").hidden = true;
  if (!editing) {
    for (const field of owner.querySelectorAll("input")) {
      field.value = field.defaultValue;
      delete field.dataset.edited;
    }
  }
  entry.app.setPosition({ height: "auto" });

  const edit = owner.querySelector('[data-shared-action="edit"]');

  (editing ? input : (edit ?? input)).focus();
}

export function localEdit(entry, button) {
  const action = button.dataset.sharedAction;

  if (action !== "edit" && action !== "discard") return false;
  toggle(entry, button.closest("[data-share-owner]"), action === "edit");

  return true;
}

export function bindDrafts(entry) {
  const { root } = entry;

  root.oninput = (event) => {
    const owner = event.target.closest("[data-share-owner]");

    if (!owner) return;
    owner.setAttribute("data-editing", "");
    event.target.dataset.edited = "true";
  };
  root.onkeydown = (event) => {
    const owner = event.target.closest("[data-editing][data-share-owner]");

    if (!owner || !cancelsEdit(event)) return;
    event.preventDefault();
    event.stopPropagation();
    toggle(entry, owner, false);
  };
}

export function restoreDrafts(old, root, pending, focused) {
  let target;

  for (const owner of old.querySelectorAll("[data-editing][data-share-owner]")) {
    const actorId = owner.dataset.shareOwner;
    const next = root.querySelector('[data-share-owner="' + CSS.escape(actorId) + '"]');

    if (!next || !next.querySelector("input") || actorId === pending) continue;
    next.setAttribute("data-editing", "");
    for (const prior of owner.querySelectorAll("[data-share-amount]")) {
      const input = next.querySelector('[data-share-amount="' + prior.dataset.shareAmount + '"]');

      if (prior === focused) target = input;
      if (!input || !prior.dataset.edited) continue;
      input.value = prior.value;
      input.dataset.edited = "true";
    }
  }
  if (!old.contains(focused)) return;
  (
    target ??
    root.querySelector('[data-shared-action="confirm"]:enabled') ??
    root.querySelector('[data-shared-action="approve"]') ??
    root.querySelector("h2")
  )?.focus({ preventScroll: true });
}
