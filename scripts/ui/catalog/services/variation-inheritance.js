import { localExtras } from "../../currencies/currency-picker.js";
import { rewardTerm } from "../../../domains/catalog/services/reward-terms-core.js";
import { quantityTerm } from "../../../domains/catalog/expression-terms-core.js";
import { parameterRows } from "./service-inputs.js";
import { catalogInputs } from "./service-presentation.js";
import { selectedCatalogPrices } from "../../blocks/term-editor/catalog-prices.js";
import { selectedRewards } from "../../blocks/term-editor/reward-lines.js";
import { serviceTermLabels } from "./services-list.js";
import { descriptionExcerpt, readDescription } from "../../blocks/rich-description/descriptions.js";
import { translate } from "../../../infrastructure/foundry/client-messages.js";

function draftPrice(main) {
  return selectedCatalogPrices(main).map((line) => ({
    ...line,
    ...quantityTerm(line.quantity),
  }));
}

function draftInputs(values, sourceName) {
  return parameterRows(values).map((row) => ({
    ...row,
    sourceName,
    options: row.choices
      ?.split(",")
      .map((choice) => choice.trim())
      .filter(Boolean),
  }));
}

export async function variationInheritance(form) {
  const values = new FormData(form);
  const main = form.querySelector("[data-service-main]");
  const source = values.get("name") || translate("CatalogService");
  const parameters = draftInputs(values, source);
  const inherited = (label) =>
    translate("PlaceInheritedValue", { source, value: label || translate("None") });
  const price = draftPrice(main);
  const rewards = selectedRewards(main).map(rewardTerm);
  const labels = await serviceTermLabels({ price, rewards });
  const { description, descriptionFormat } = readDescription(main);
  const table = values.get("sourceType") === "table" && game.tables.get(values.get("tableId"));
  const sourceTerms =
    values.get("sourceType") === "table"
      ? { type: "table", tableId: values.get("tableId") }
      : { type: "text", text: description, format: descriptionFormat };

  return {
    terms: { source: sourceTerms, price, rewards, ...localExtras(main) },
    description: inherited(
      table?.visible ? table.name : descriptionExcerpt(description, descriptionFormat),
    ),
    price: inherited(labels.price.join(translate("PriceSeparator"))),
    rewards: inherited(labels.rewards.join(translate("PriceSeparator"))),
    inputs: catalogInputs(parameters),
    parameters,
    inputsTitle: translate("CatalogInputsFrom", { name: source }),
  };
}
