import { LOCALE_PREFIX, MODULE_ID } from "../core/identity.js";
import { appendInvoiceActions, renderDialogContent } from "./templates/dom.js";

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

export async function dialog(
  name,
  title,
  templateContext,
  buttons,
  { render, close, ...options } = {},
) {
  const content = await renderDialogContent(name, templateContext);
  const application = new foundry.applications.api.DialogV2({
    id: `${MODULE_ID}-${name}`,
    window: { title },
    position: { width: 460 },
    content,
    buttons,
    ...options,
  });
  application.addEventListener("render", (event) => {
    application.element.setAttribute("aria-label", title);
    render?.(event, application);
  });
  if (close) application.addEventListener("close", close, { once: true });
  return application.render({ force: true });
}

export async function addInvoiceActions(element, actions) {
  if (!(await appendInvoiceActions(element, game.user.isGM))) return;
  for (const [name, open] of Object.entries(actions)) {
    element
      .querySelector(`[data-invoice-${name}]`)
      ?.addEventListener("click", () => observe(open()));
  }
}
