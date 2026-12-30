import { MODULE_ID } from "../../core/identity.js";

const pending = new Map();

export function paneLockKey(pane) {
  const instance = pane.dataset.paneKey ?? pane.dataset.managerPanel;

  return instance && "gridHeaderLocks." + instance;
}

export function readGridLock(key) {
  if (!key) return;

  return pending.has(key) ? pending.get(key).preference : game.user.getFlag(MODULE_ID, key);
}

export function flushGridLocks() {
  return Promise.allSettled(Array.from(pending.values(), ({ commit }) => commit));
}

export function saveGridLock(key, locked, open) {
  if (!key) return;

  const preference = locked ? (open ? "expanded" : "compact") : null;
  const previous = pending.get(key)?.commit ?? Promise.resolve();
  const commit = previous
    .catch(() => {})
    .then(() =>
      preference
        ? game.user.setFlag(MODULE_ID, key, preference)
        : game.user.unsetFlag(MODULE_ID, key),
    );

  pending.set(key, { preference, commit });
  commit
    .catch((error) => ui.notifications.error(error.message))
    .finally(() => {
      if (pending.get(key)?.commit === commit) pending.delete(key);
    });
}
