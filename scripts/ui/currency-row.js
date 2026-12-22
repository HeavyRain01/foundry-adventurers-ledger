import { coinStep } from "../core/denominations.js";
import { currencyVisible } from "../invoices/currency-setting.js";
import { reportingLabel } from "../invoices/reporting-currencies.js";
import { currencyFields } from "./currency-form.js";
import { translate, observe } from "./dialogs.js";
import { currencyIcon } from "./currency-icon.js";
const kinds = {
  actor: "ActorField",
  source: "CurrencyItemStorage",
  pf2eCoin: "PF2eCoin",
  owned: "CurrencyOwned",
};
export async function displayRow(definition) {
  const { kind, storage, label, icon, quantityPath } = currencyFields(definition);
  return {
    label: reportingLabel(definition),
    minimum: definition.precision
      ? translate("Conversion.Minimum", { amount: coinStep(definition.precision) })
      : translate("Conversion.Whole"),
    visible: currencyVisible(definition),
    toggle: translate("Conversion.Toggle", { name: label }),
    image: (await currencyIcon(kind, storage, icon)).path,
    summary: [
      translate(kinds[kind]),
      kind === "source" && quantityPath ? quantityPath : storage,
    ].join(" · "),
    edit: translate("CurrencyEditNamed", { name: label }),
    remove: translate("CurrencyDeleteNamed", { name: label }),
  };
}

export function bindVisibility(content, state, list) {
  content.addEventListener("change", (event) => {
    const toggle = event.target.closest("[data-show-currency]");
    if (!toggle) return;
    const index = Number(toggle.closest("[data-currency-row]").dataset.currencyRow);
    state.rows[index].visible = toggle.checked;
    observe(list(state, '[data-currency-row="' + index + '"] [data-show-currency]'));
  });
}
