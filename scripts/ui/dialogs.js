import { observe } from "../infrastructure/foundry/client-messages.js";
import { MODULE_ID } from "../core/identity.js";
import { appendInvoiceActions, renderDialogContent } from "./templates/dom.js";

export { observe, reportError, translate } from "../infrastructure/foundry/client-messages.js";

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

export async function addLedgerLauncher(element, open) {
  if (!(await appendInvoiceActions(element))) return;
  element.querySelector("[data-invoice-manager]").addEventListener("click", () => observe(open()));
}
