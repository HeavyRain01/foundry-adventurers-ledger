import { conflicts, reviewDraft } from "../starter/review-core.js";
import { priceSlots } from "../starter/preset-core.js";
import { translate } from "./dialogs.js";

export const local = (key, values) => translate("Starter." + key, values);
const choice = (option, label, current) => ({ value: option, label, selected: option === current });
const profiles = {
  generic: "Generic",
  dnd5e: "D&D 5e",
  pf2e: "Pathfinder 2e",
  TheWitcherTRPG: "The Witcher TRPG",
};
const languages = { en: "English", ru: "Русский", uk: "Українська" };

export function resetDraft(model, language) {
  const { preset, dictionaries, entries, options } = model;
  const draft = reviewDraft(preset, dictionaries, language, entries, local("Suffix"));
  draft.profile = model.draft?.profile ?? options.system ?? "generic";
  draft.currency = model.draft?.currency ?? options.generic[0]?.id;
  model.draft = draft;
}

function contents(preset, text) {
  const names = (keys) => keys.map((key) => text[key]).join(", ");
  const groups = Object.keys(preset.categories).map((key) => ({
    label: text[key],
    values: names(
      Object.keys(preset.services).filter((service) => preset.services[service].category === key),
    ),
  }));
  groups.push({ label: local("Places"), values: names(Object.keys(preset.places)) });
  groups.push({ label: local("Table"), values: names(Object.keys(preset.tables)) });
  return groups;
}

function settings({ preset, draft, options }) {
  const generic = draft.profile === "generic";
  const available = [options.system, "generic"].filter(Boolean);
  return {
    languages: preset.languages.map((key) => choice(key, languages[key], draft.language)),
    profiles: available.map((key) =>
      choice(key, key === "generic" ? local("Generic") : profiles[key], draft.profile),
    ),
    currencies:
      generic &&
      options.generic.map((currency) => choice(currency.id, currency.label, draft.currency)),
    hint: local(generic ? "OneCurrency" : draft.profile === "TheWitcherTRPG" ? "Crown" : "Coins"),
    missing: !priceSlots(options, draft.profile, draft.currency),
  };
}

function matches(model, text) {
  const { preset, draft, entries } = model;
  const categories = entries.filter((row) => row.kind === "category");
  const rows = Object.keys(preset.categories).map((key) => {
    const current = draft.mapping[key];
    return {
      key,
      label: text[key],
      choices: [
        choice("", local("New"), current),
        ...categories.map((row) => choice(row.id, row.name, current)),
      ],
    };
  });
  const errors = conflicts(preset, text, draft, entries);
  const reused = Object.values(draft.mapping).filter(Boolean).length;
  return {
    rows,
    existing: categories.length > 0,
    errors,
    count: errors.length + reused,
    summary: categories.length
      ? local("Reuse", { added: rows.length - reused, reused })
      : local("Fresh", { name: text.General }),
    invalid: errors.some((row) => row.invalid),
  };
}

function stats(preset) {
  const services = Object.values(preset.services);
  return {
    services: services.length,
    places: Object.keys(preset.places).length,
    variations: services.reduce(
      (count, row) => count + Object.keys(row.variations ?? {}).length,
      0,
    ),
    tables: Object.keys(preset.tables).length,
  };
}

function statusText(page, state, totals, done, total) {
  if (!state) return {};
  return {
    heading: local(page + "Title"),
    message: local(page + "Message", totals),
    status: local(page + "Status", { done, total }),
    hintStatus: local(page + "Hint", { remaining: total - done }),
  };
}

export function starterContext(model) {
  const { preset, draft, dictionaries, page, saved } = model;
  const text = dictionaries[draft.language];
  const counts = stats(preset);
  const match = matches(model, text);
  const totals = {
    ...counts,
    categories: match.rows.length - Object.values(draft.mapping).filter(Boolean).length,
  };
  const done = saved?.done.length ?? 0,
    total = saved?.total ?? totals.categories + counts.services + counts.places + counts.tables;
  const state = ["busy", "success", "installed", "importing", "retry"].includes(page);
  return {
    [page]: true,
    showProgress: page === "retry" || page === "importing",
    ...counts,
    ...match,
    ...settings(model),
    state,
    alert: model.alert,
    serviceCount: local("ServicesCount", counts),
    placeCount: local("PlacesCount", counts),
    groups: page === "contents" && contents(preset, text),
    needReview: local("Matches", { count: match.count }),
    ...statusText(page, state, totals, done, total),
    done,
    total,
    view: page === "installed" || page === "success",
  };
}
