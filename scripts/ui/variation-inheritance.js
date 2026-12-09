import { parameterRows } from "./service-inputs.js";
import { catalogInputs } from "./service-presentation.js";
import { selectedCatalogPrices } from "./catalog-prices.js";
import { selectedRewards } from "./reward-lines.js";
import { serviceTermLabels } from "./services-list.js";
import { descriptionExcerpt, readDescription } from "./descriptions.js";
import { translate } from "./dialogs.js";

function draftPrice(main) {
  return selectedCatalogPrices(main).map((line) => ({
    ...line,
    ...(line.quantity.startsWith("@")
      ? { parameter: line.quantity.slice(1) }
      : { amount: line.quantity }),
  }));
}

function draftInputs(values) {
  return catalogInputs(
    parameterRows(values).map((row) => ({
      ...row,
      options: row.choices?.split(",").filter(Boolean),
    })),
  );
}

export async function variationInheritance(form) {
  const values = new FormData(form);
  const main = form.querySelector("[data-service-main]");
  const source = values.get("name") || translate("CatalogService");
  const inherited = (label) =>
    translate("PlaceInheritedValue", { source, value: label || translate("None") });
  const price = draftPrice(main);
  const rewards = selectedRewards(main);
  const labels = await serviceTermLabels({ price, rewards });
  const { description, descriptionFormat } = readDescription(main);
  const table = values.get("sourceType") === "table" && game.tables.get(values.get("tableId"));
  const sourceTerms =
    values.get("sourceType") === "table"
      ? { type: "table", tableId: values.get("tableId") }
      : { type: "text", text: description, format: descriptionFormat };
  return {
    terms: { source: sourceTerms, price, rewards },
    description: inherited(
      table?.visible ? table.name : descriptionExcerpt(description, descriptionFormat),
    ),
    price: inherited(labels.price.join(translate("PriceSeparator"))),
    rewards: inherited(labels.rewards.join(translate("PriceSeparator"))),
    inputs: draftInputs(values),
    inputsTitle: translate("CatalogInputsFrom", { name: source }),
  };
}
