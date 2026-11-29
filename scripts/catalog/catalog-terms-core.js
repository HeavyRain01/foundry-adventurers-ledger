import { escapeDescription, RICH_DESCRIPTION } from "../core/description.js";
import { MAX_PRICE_LINES } from "../invoices/tender-core.js";
import { PARAMETER_NAME } from "./catalog-core.js";

export function parseParameters(rows) {
  if (rows.length > 24) return null;
  const parameters = [];
  for (const { name, type, choices } of rows) {
    if (!PARAMETER_NAME.test(name) || parameters.some((parameter) => parameter.name === name))
      return null;
    if (type === "text" || type === "number") parameters.push({ name, type });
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
  if (fields.sourceType === "text" && fields.description.trim())
    terms.source = {
      type: "text",
      text: fields.description.trim(),
      ...(fields.descriptionFormat === RICH_DESCRIPTION && { format: RICH_DESCRIPTION }),
    };
  else if (fields.sourceType === "table" && fields.tableId)
    terms.source = { type: "table", tableId: fields.tableId };
  else if (required || fields.sourceType) return null;
  if (priceRows.length > MAX_PRICE_LINES) return null;
  if (!priceRows.length && (required || fields.clearPrice)) terms.price = [];
  if (priceRows.length) {
    terms.price = [];
    for (const { tender, quantity } of priceRows) {
      const amount = Number(quantity);
      const parameter = quantity.startsWith("@") ? quantity.slice(1) : null;
      if (Number.isSafeInteger(amount) && amount > 0) terms.price.push({ tender, amount });
      else if (parameters.some(({ name, type }) => name === parameter && type === "number"))
        terms.price.push({ tender, parameter });
      else return null;
    }
  }
  return terms;
}

export function resolveInputs(parameters, values) {
  const inputs = [];
  for (const { name, type, options } of parameters) {
    const input = typeof values[name] === "string" ? values[name].trim() : "";
    if (!input || input.length > 100) return null;
    if (type === "choice" && !options.includes(input)) return null;
    if (type === "number" && !Number.isFinite(Number(input))) return null;
    inputs.push([name, type === "number" ? Number(input) : input]);
  }
  return Object.fromEntries(inputs);
}

export function interpolateDescription(text, inputs, format) {
  let valid = true;
  const description = text.replace(/\{\{([a-zA-Z][a-zA-Z0-9_]*)\}\}/g, (token, parameter) => {
    if (Object.hasOwn(inputs, parameter))
      return format === RICH_DESCRIPTION
        ? escapeDescription(inputs[parameter])
        : String(inputs[parameter]);
    valid = false;
    return token;
  });
  return valid ? description : null;
}

export function resolvePrice(price, inputs, tenders) {
  const selections = [];
  for (const { tender, amount, parameter } of price) {
    const tenderId = tenders.get(tender);
    if (!tenderId) return { error: "CatalogTenderUnavailable" };
    const quantity = parameter ? inputs[parameter] : amount;
    if (!Number.isSafeInteger(quantity) || quantity < 1) return { error: "CatalogInvalidQuantity" };
    selections.push({ tenderId, amount: quantity });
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
    const tenderId = tenders.get(reward.tenderId);
    if (!tenderId) return { error: "CatalogRewardTenderUnavailable" };
    rewardSelections.push({ ...reward, tenderId });
  }
  return { ...resolved, rewardSelections };
}
