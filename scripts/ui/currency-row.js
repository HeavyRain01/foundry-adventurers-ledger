import { currencyFields } from "./currency-form.js";
import { translate } from "./dialogs.js";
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
    label,
    image: (await currencyIcon(kind, storage, icon)).path,
    summary: [
      translate(kinds[kind]),
      kind === "source" && quantityPath ? quantityPath : storage,
    ].join(" · "),
    edit: translate("CurrencyEditNamed", { name: label }),
    remove: translate("CurrencyDeleteNamed", { name: label }),
  };
}
