import { MODULE_ID } from "../../core/identity.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";
import { composeView } from "./guided/guided-core.js";

const pending = new WeakMap();

export function preferredView(user = game.user) {
  return pending.get(user)?.view ?? composeView(user.getFlag(MODULE_ID, "composeView"));
}

export function rememberView(view, user = game.user) {
  const prior = pending.get(user)?.commit ?? Promise.resolve();
  const commit = prior
    .then(() => user.setFlag(MODULE_ID, "composeView", view))
    .catch(() => {
      if (pending.get(user)?.commit === commit)
        ui.notifications.warn(translate("Guided.PreferenceFailed"));
    })
    .finally(() => {
      if (pending.get(user)?.commit === commit) pending.delete(user);
    });

  pending.set(user, { view, commit });

  return commit;
}
