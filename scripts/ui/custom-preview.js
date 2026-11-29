import { observe, translate } from "./dialogs.js";
import { quoteDisplay } from "./quote-display.js";
import { renderDialogContent } from "./templates/dom.js";

export function bindCustomPreview(root, preview, readForm) {
  const button = root.querySelector("[data-custom-preview]");
  const target = root.querySelector("[data-custom-result]");
  const form = button.form;
  const fields = root.querySelector("[data-compose-fields]") ?? form;
  let snapshot;
  let revision = 0;
  const invalidate = () => {
    revision++;
    snapshot = undefined;
    target.replaceChildren();
  };
  async function show() {
    if (!form.reportValidity()) return;
    const attempt = ++revision;
    const quote = await preview(readForm(form));
    const context = quote.error ? { error: translate(quote.error) } : quoteDisplay(quote.snapshot);
    const content = await renderDialogContent("catalog-preview", context);
    if (attempt !== revision || !form.isConnected) return;
    snapshot = quote.snapshot;
    target.replaceChildren(content);
  }
  fields.addEventListener("input", invalidate);
  fields.addEventListener("change", invalidate);
  button.addEventListener("click", () => observe(show()));
  return () => snapshot;
}
