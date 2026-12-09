import { validAmount } from "../core/amount.js";
import { escapeDescription, RICH_DESCRIPTION } from "../core/description.js";
import { itemChargeTender, MAX_PRICE_LINES } from "../invoices/tender-core.js";
import { PARAMETER_NAME } from "./catalog-core.js";

export function parseParameters(rows) {
  if (rows.length > 24) return null;
  const parameters = [];
  for (const { name, type, choices, tableId, formula } of rows) {
    if (!PARAMETER_NAME.test(name) || parameters.some((parameter) => parameter.name === name))
      return null;
    if (type === "text" || type === "number") parameters.push({ name, type });
    else if (type === "inlineRoll" && formula?.trim() && formula.length <= 100)
      parameters.push({ name, type, formula: formula.trim() });
    else if (type === "rollTable" && tableId) parameters.push({ name, type, tableId });
    else if (type === "choice") {
      const options = [
        ...new Set(
          choices
            .split(",")
            .map((choice) => choice.trim())
            .filter(Boolean),
        ),
      ];
      if (!options.length || options.length > 24 || options.some((choice) => choice.length > 100))
        return null;
      parameters.push({ name, type, options });
    } else return null;
  }
  return parameters;
}

export function parseTerms(fields, priceRows, parameters, required) {
  const terms = {};
  if (fields.sourceType === "text")
    terms.source = {
      type: "text",
      text: (fields.description ?? "").trim(),
      ...(fields.descriptionFormat === RICH_DESCRIPTION && { format: RICH_DESCRIPTION }),
    };
  else if (fields.sourceType === "table" && fields.tableId)
    terms.source = { type: "table", tableId: fields.tableId };
  else if (required || fields.sourceType) return null;
  const price = parsePriceRows(priceRows, parameters);
  if (!price) return null;
  if (price.length || required || fields.clearPrice) terms.price = price;
  return terms;
}

function parsePriceRows(priceRows, parameters) {
  if (priceRows.length > MAX_PRICE_LINES) return null;
  const price = [];
  for (const { tender, quantity, item, img, precision } of priceRows) {
    const amount = Number(quantity);
    const positiveInteger = Number.isSafeInteger(amount) && amount > 0;
    if (item) {
      const normalized = itemChargeTender(item);
      if (!positiveInteger || !normalized) return null;
      price.push({ item: normalized, amount, ...(img && { img }) });
      continue;
    }
    if (!tender) return null;
    const parameter = quantity.startsWith("@") ? quantity.slice(1) : null;
    if (validAmount(quantity, precision)) price.push({ tender, amount });
    else if (
      parameters.some(
        ({ name, type }) => name === parameter && ["number", "inlineRoll"].includes(type),
      )
    )
      price.push({ tender, parameter });
    else return null;
  }
  return price;
}

export function resolveInputs(parameters, values) {
  const inputs = [];
  for (const { name, type, options } of parameters) {
    if (type === "rollTable") continue;
    if (type === "inlineRoll") {
      inputs.push([name, "{{" + name + "}}"]);
      continue;
    }
    const input = typeof values[name] === "string" ? values[name].trim() : "";
    if (!input || input.length > 100) return null;
    if (type === "choice" && !options.includes(input)) return null;
    if (type === "number" && !Number.isFinite(Number(input))) return null;
    inputs.push([name, type === "number" ? Number(input) : input]);
  }
  return Object.fromEntries(inputs);
}

export function interpolateDescription(text, inputs, format, allowUnresolved = false) {
  let valid = true;
  const description = text.replace(/\{\{([a-zA-Z][a-zA-Z0-9_]*)\}\}/g, (token, parameter) => {
    if (Object.hasOwn(inputs, parameter))
      return format === RICH_DESCRIPTION
        ? escapeDescription(inputs[parameter])
        : String(inputs[parameter]);
    valid = false;
    return token;
  });
  return valid || allowUnresolved ? description : null;
}

export function resolvePrice(price, inputs, tenders) {
  const selections = [];
  for (const { tender, amount, parameter, item } of price) {
    const choice = item ? null : tenders.get(tender);
    const tenderId = choice?.id ?? choice;
    if (!item && !tenderId) return { error: "CatalogTenderUnavailable" };
    const quantity = parameter ? inputs[parameter] : amount;
    const precision = choice?.precision;
    if (!validAmount(quantity, precision))
      return { error: precision ? "CatalogInvalidFraction" : "CatalogInvalidQuantity" };
    selections.push(item ? { item, amount: quantity } : { tenderId, amount: quantity });
  }
  return { selections };
}

export function resolveQuoteSelections({ price = [], rewards = [] }, inputs, tenders) {
  const resolved = resolvePrice(price, inputs, tenders);
  if (resolved.error) return resolved;
  const rewardSelections = [];
  for (const reward of rewards) {
    if (!reward.tenderId) {
      rewardSelections.push(reward);
      continue;
    }
    const choice = tenders.get(reward.tenderId);
    const tenderId = choice?.id ?? choice;
    if (!tenderId) return { error: "CatalogRewardTenderUnavailable" };
    rewardSelections.push({ ...reward, tenderId });
  }
  return { ...resolved, rewardSelections };
}
