import { records, STARTER_KIND } from "./preset-core.js";

export const IMPORT_RESULT = Object.freeze({
  BUSY: "busy",
  SUCCESS: "success",
  INSTALLED: "installed",
  RETRY: "retry",
  CHANGED: "changed",
});

const fold = (name) => name.trim().normalize("NFC").toLowerCase();

export function nameMatches(entries, kind, name) {
  return entries.filter((row) => row.kind === kind && fold(row.name) === fold(name));
}

export function reviewDraft(preset, dictionaries, language, entries, suffix) {
  const mapping = {},
    names = {};

  for (const { kind, key } of records(preset)) {
    const title = dictionaries[language][key];
    const matches = nameMatches(entries, kind, title);

    if (kind === STARTER_KIND.CATEGORY) {
      const labels = Object.values(dictionaries).map((dict) => fold(dict[key]));
      const candidates = entries.filter(
        (row) => row.kind === kind && labels.includes(fold(row.name)),
      );

      mapping[key] = candidates.length === 1 ? candidates[0].id : "";
    }
    if (!matches.length) continue;

    const base = title + " (" + suffix + ")";
    let next = base;

    for (let index = 2; nameMatches(entries, kind, next).length; index++) next = base + " " + index;
    names[key] = next;
  }

  return { language, mapping, names };
}

export function conflicts(preset, dict, draft, entries) {
  const pending = [];
  const used = entries.slice();

  for (const { kind, key } of records(preset)) {
    if (draft.mapping[key]) continue;

    const name = (draft.names[key] ?? dict[key]).trim();
    const invalid = !name || nameMatches(used, kind, name).length > 0;

    if (invalid || Object.hasOwn(draft.names, key))
      pending.push({ key, kind, name, invalid, original: dict[key] });
    used.push({ name, kind });
  }

  return pending;
}

export function reserveIds(preset, mapping, allocate) {
  const ids = {};

  for (const { key, row } of records(preset)) {
    ids[key] = mapping[key] || allocate();
    for (const variant of Object.keys(row.variations ?? {})) ids[variant] = allocate();
  }

  return ids;
}

export function catalogSignature(entries) {
  return JSON.stringify(
    entries.map(({ kind, id: recordId, name }) => [kind, recordId, name]).sort(),
  );
}
