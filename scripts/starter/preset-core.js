import { tenderKey } from "../invoices/tender-core.js";

export function priceOptions(preset, system, currencies) {
  const usable = currencies.filter(
    (currency) =>
      currency.kind === "actor" ||
      currency.match?.type === "source" ||
      (system === "pf2e" && currency.match?.type === "pf2eCoin"),
  );
  const generic = usable.map((currency) => ({ id: tenderKey(currency), label: currency.label }));
  const slots = {};
  for (const [, slot] of Object.values(preset.prices[system] ?? {})) {
    const unit = slot === "primary" ? "crown" : slot;
    const match = usable.find((currency) =>
      system === "pf2e"
        ? currency.match?.type === "pf2eCoin" && currency.match.value === unit
        : currency.kind === "actor" && currency.path === "system.currency." + unit,
    );
    if (!match) return { generic };
    slots[slot] = tenderKey(match);
  }
  return { generic, ...(Object.keys(slots).length && system !== "generic" && { system, slots }) };
}

export function priceSlots(options, profile, currency) {
  if (profile === "generic")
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
    ["category", preset.categories],
    ["table", preset.tables],
    ["service", preset.services],
    ["place", preset.places],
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
      if (kind === "category" && row.description) entry.description = text(row.description);
      if (kind === "service") Object.assign(entry, service(row, context));
      if (kind === "place") entry.links = links(row, context);
      if (kind === "table") {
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
