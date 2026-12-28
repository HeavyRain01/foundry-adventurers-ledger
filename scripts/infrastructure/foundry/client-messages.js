import { LOCALE_PREFIX, MODULE_ID } from "../../core/identity.js";

export function translate(key, substitutions) {
  const path = `${LOCALE_PREFIX}.${key}`;

  return substitutions ? game.i18n.format(path, substitutions) : game.i18n.localize(path);
}

export function reportError(error) {
  console.error(MODULE_ID, error);
  ui.notifications.error(translate("UnexpectedError"));
}

export function observe(task) {
  Promise.resolve(task).catch(reportError);
}
