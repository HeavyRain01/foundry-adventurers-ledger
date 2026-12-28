import { renderDialogContent } from "../templates/dom.js";
import { TENDER_MATCH } from "../../domains/currencies/tenders/tender-core.js";
import { coinStep } from "../../core/denominations.js";
import { currencyVisible } from "../../infrastructure/foundry/currency-setting.js";
import { reportingLabel } from "../../infrastructure/foundry/reporting-currencies.js";
import { storageLabel } from "./currency-form.js";
import { currencyFields } from "../../domains/currencies/tenders/definitions-core.js";
import { translate, observe } from "../../infrastructure/foundry/client-messages.js";
import { currencyIcon } from "./currency-icon.js";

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
      translate(storageLabel(kind)),
      kind === TENDER_MATCH.SOURCE && quantityPath ? quantityPath : storage,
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

export async function restoreConfirmation(warnDraft) {
  const labels = ["CurrencyRestoreTitle", "CurrencyRestoreHelp", "Cancel", "RestoreDefaults"];
  const [title, message, cancelLabel, confirmLabel] = labels.map((key) => translate(key));

  return renderDialogContent("currencies", {
    confirm: true,
    title,
    message,
    cancelLabel,
    confirmLabel,
    warnDraft,
  });
}
