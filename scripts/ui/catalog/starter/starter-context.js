import {
  conflicts,
  IMPORT_RESULT,
  reviewDraft,
} from "../../../domains/catalog/starter/review-core.js";
import {
  GENERIC_PROFILE,
  priceSlots,
  STARTER_KIND,
} from "../../../domains/catalog/starter/preset-core.js";
import { translate } from "../../../infrastructure/foundry/client-messages.js";

export const local = (key, values) => translate("Starter." + key, values);

const choice = (option, label, current) => ({ value: option, label, selected: option === current });

export const STARTER_PAGE = Object.freeze({
  FIRST: "first",
  REVIEW: "review",
  CATEGORIES: "categories",
  CONTENTS: "contents",
  IMPORTING: "importing",
});

const STATUS_PAGES = [
  IMPORT_RESULT.BUSY,
  IMPORT_RESULT.SUCCESS,
  IMPORT_RESULT.INSTALLED,
  STARTER_PAGE.IMPORTING,
  IMPORT_RESULT.RETRY,
];

export function initialPage(saved, trigger) {
  if (saved?.complete) return IMPORT_RESULT.INSTALLED;
  if (saved) return IMPORT_RESULT.RETRY;

  return trigger ? STARTER_PAGE.REVIEW : STARTER_PAGE.FIRST;
}

const LANGUAGES = Object.freeze({ en: "English", ru: "Русский", uk: "Українська" });

export function resetDraft(model, language) {
  const { preset, dictionaries, entries, options } = model;
  const draft = reviewDraft(preset, dictionaries, language, entries, local("Suffix"));

  draft.profile = model.draft?.profile ?? options.system ?? GENERIC_PROFILE;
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
  const generic = draft.profile === GENERIC_PROFILE;
  const available = [options.system, GENERIC_PROFILE].filter(Boolean);

  return {
    languages: preset.languages.map((key) => choice(key, LANGUAGES[key], draft.language)),
    profiles: available.map((key) =>
      choice(key, key === GENERIC_PROFILE ? local("Generic") : options.label, draft.profile),
    ),
    currencies:
      generic &&
      options.generic.map((currency) => choice(currency.id, currency.label, draft.currency)),
    hint: local(generic ? "OneCurrency" : options.hint),
    missing: !priceSlots(options, draft.profile, draft.currency),
  };
}

function matches(model, text) {
  const { preset, draft, entries } = model;
  const categories = entries.filter((row) => row.kind === STARTER_KIND.CATEGORY);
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
  const state = STATUS_PAGES.includes(page);

  return {
    [page]: true,
    showProgress: page === IMPORT_RESULT.RETRY || page === STARTER_PAGE.IMPORTING,
    ...counts,
    ...match,
    ...settings(model),
    state,
    alert: model.alert,
    serviceCount: local("ServicesCount", counts),
    placeCount: local("PlacesCount", counts),
    groups: page === STARTER_PAGE.CONTENTS && contents(preset, text),
    needReview: local("Matches", { count: match.count }),
    ...statusText(page, state, totals, done, total),
    done,
    total,
    view: page === IMPORT_RESULT.INSTALLED || page === IMPORT_RESULT.SUCCESS,
  };
}
