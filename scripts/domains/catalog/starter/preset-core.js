import { tenderKey, TENDER_MATCH } from "../../currencies/tenders/tender-core.js";

export const GENERIC_PROFILE = "generic";

export const STARTER_KIND = Object.freeze({
  CATEGORY: "category",
  TABLE: "table",
  SERVICE: "service",
  PLACE: "place",
});

export function priceOptions(preset, { profile, slotFor, grantable }, currencies) {
  const usable = currencies.filter(
    (currency) =>
      currency.kind === "actor" ||
      currency.match?.type === TENDER_MATCH.SOURCE ||
      grantable(currency),
  );
  const generic = usable.map((currency) => ({ id: tenderKey(currency), label: currency.label }));
  const slots = {};

  for (const [, slot] of Object.values(preset.prices[profile] ?? {})) {
    const match = usable.find((currency) => slotFor(currency) === slot);

    if (!match) return { generic };
    slots[slot] = tenderKey(match);
  }

  return {
    generic,
    ...(Object.keys(slots).length && profile !== GENERIC_PROFILE && { system: profile, slots }),
  };
}

export function priceSlots(options, profile, currency) {
  if (profile === GENERIC_PROFILE)
    return options.generic.some((candidate) => candidate.id === currency)
      ? { primary: currency }
      : null;

  return options.system === profile ? options.slots : null;
}

function amountLine(ref, context, key) {
  const [amount, slot] = context.rates[ref.currencyFrom ?? ref.expressionFrom ?? ref];
  const tender = context.slots[slot];

  if (!tender) throw Error("Missing currency slot");

  const quantity = ref.parameter
    ? { parameter: ref.parameter }
    : ref.expressionFrom
      ? { expression: amount }
      : { amount };

  return { [key]: tender, ...quantity };
}

function parameters(inputs, context) {
  return Object.entries(inputs ?? {}).map(([name, input]) => {
    const row = { name, type: input.type };

    if (input.options) row.options = input.options.map(context.text);
    if (input.table) row.tableId = context.ids[input.table];
    if (input.formulaFrom) row.formula = context.rates[input.formulaFrom][0];

    return row;
  });
}

function terms(row, context) {
  const resolved = {};

  if (row.description) resolved.source = { type: "text", text: context.text(row.description) };
  if (row.price) resolved.price = [amountLine(row.price, context, "tender")];
  if (row.reward) resolved.rewards = [amountLine(row.reward, context, "tenderId")];
  if (row.options)
    resolved.inputs = Object.entries(row.options).map(([name, options]) => ({
      name,
      type: "choice",
      options: options.map(context.text),
    }));

  return resolved;
}

function service(row, context) {
  const variations = Object.entries(row.variations ?? {}).map(([key, variation]) => ({
    id: context.ids[key],
    name: context.text(key),
    image: variation.image,
    terms: terms(variation, context),
  }));

  return {
    categoryId: context.ids[row.category],
    parameters: parameters(row.inputs, context),
    terms: terms(row, context),
    variations,
  };
}

function links(row, context) {
  return Object.entries(row.links).map(([key, link]) => ({
    attachment: {
      serviceId: context.ids[key],
      name: context.name(key),
      terms: terms(link, context),
    },
    overrides: Object.entries(link.variations ?? {}).map(([variant, variation]) => ({
      variantId: context.ids[variant],
      name: context.text(variant),
      terms: terms(variation, context),
    })),
  }));
}

export function records(preset) {
  return [
    [STARTER_KIND.CATEGORY, preset.categories],
    [STARTER_KIND.TABLE, preset.tables],
    [STARTER_KIND.SERVICE, preset.services],
    [STARTER_KIND.PLACE, preset.places],
  ].flatMap(([kind, group]) => Object.entries(group).map(([key, row]) => ({ kind, key, row })));
}

export function buildRecords(preset, dictionary, plan) {
  const text = (key) => {
    if (!dictionary[key]) throw Error("Missing preset translation: " + key);

    return dictionary[key];
  };
  const context = {
    ...plan,
    text,
    rates: preset.prices[plan.profile],
    name: (key) => plan.names[key]?.trim() || text(key),
  };

  return records(preset)
    .filter(({ key }) => !plan.mapping[key])
    .map(({ kind, key, row }) => {
      const entry = { kind, name: context.name(key), image: row.image };

      if (kind === STARTER_KIND.CATEGORY && row.description)
        entry.description = text(row.description);
      if (kind === STARTER_KIND.SERVICE) Object.assign(entry, service(row, context));
      if (kind === STARTER_KIND.PLACE) entry.links = links(row, context);
      if (kind === STARTER_KIND.TABLE) {
        entry.formula = row.formula;
        entry.results = row.results.map((resolved, index) => ({
          type: "text",
          description: text(resolved),
          range: [index + 1, index + 1],
        }));
      }

      return { key, id: plan.ids[key], entry };
    });
}
