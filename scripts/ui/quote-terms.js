import { validAmount } from "../core/amount.js";
import { bindServiceDetails } from "./service-quote-details.js";
import { termColumns } from "./catalog-term-display.js";
import { observe } from "./dialogs.js";
import { renderDialogContent } from "./templates/dom.js";

function updateAmounts(form, root) {
  const values = new FormData(form);
  for (const amount of root.querySelectorAll("[data-quote-parameter]")) {
    const parameter = amount.dataset.quoteParameter;
    const quantity = Number(values.get("input." + parameter));
    amount.textContent = validAmount(quantity, Number(amount.dataset.precision))
      ? String(quantity)
      : "@" + parameter;
  }
}

export function bindQuoteTerms(form, service) {
  bindServiceDetails(form, service);
  const root = form.querySelector("[data-quote-terms]");
  const selectors = ["serviceId", "attachmentId", "variantId"];
  let revision = 0;
  async function refresh() {
    const current = ++revision;
    const fields = Object.fromEntries(selectors.map((key) => [key, form.elements[key].value]));
    const terms = service.termsFor(fields);
    root.hidden = true;
    if (!terms) return;
    const columns = await termColumns(terms);
    const content = await renderDialogContent("quote-terms", { columns });
    if (current !== revision) return;
    root.replaceChildren(...content.children);
    updateAmounts(form, root);
    root.hidden = false;
  }
  for (const key of selectors)
    form.elements[key].addEventListener("change", () => observe(refresh()));
  for (const event of ["input", "change"])
    form.addEventListener(event, ({ target }) => {
      if (target.closest("[data-service-inputs]")) updateAmounts(form, root);
    });
  observe(refresh());
}
