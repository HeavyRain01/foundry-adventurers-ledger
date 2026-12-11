import { applyDescriptionPatch, replacementChange } from "./description-patches.js";

function diff(before, after, path = [], changes = []) {
  if (before === after) return changes;
  if (
    !before ||
    !after ||
    typeof before !== "object" ||
    typeof after !== "object" ||
    Array.isArray(before) !== Array.isArray(after)
  ) {
    changes.push(replacementChange(path, before, after));
    return changes;
  }
  for (const key of Object.keys(before).reverse()) {
    if (!Object.hasOwn(after, key)) changes.push([[...path, key]]);
  }
  for (const [key, field] of Object.entries(after)) {
    diff(Object.hasOwn(before, key) ? before[key] : undefined, field, [...path, key], changes);
  }
  return changes;
}

function apply(fields, [path, field, operation]) {
  const parent = path.slice(0, -1).reduce((object, key) => {
    if (!Object.hasOwn(object, key)) throw new Error("Invalid revision path");
    return object[key];
  }, fields);
  const key = path.at(-1);
  if (field !== undefined)
    Object.defineProperty(parent, key, {
      value:
        operation === "text" ? applyDescriptionPatch(parent[key], field) : structuredClone(field),
      enumerable: true,
      writable: true,
      configurable: true,
    });
  else if (Array.isArray(parent)) parent.splice(Number(key), 1);
  else delete parent[key];
}

// Older records hold two snapshots and reverse changes. Schedules used configuration.
function legacyFields(versions) {
  let fields;
  return versions
    .toReversed()
    .map((row) => {
      if (row.fields || row.configuration)
        fields = JSON.parse(JSON.stringify(row.fields ?? row.configuration));
      else for (const [key, field] of row.reverse) apply(fields, [[key], field]);
      return structuredClone(fields);
    })
    .reverse();
}

export function revisionStates(versions = []) {
  if (!versions[0]?.patch) return legacyFields(versions);
  const fields = {};
  return versions.map((row) => {
    for (const change of row.patch) apply(fields, change);
    return structuredClone(fields);
  });
}

export function versionFields(versions, number) {
  const index = versions.findIndex((row) => row.number === number);
  if (index < 0) return;
  if (!versions[0].patch) return legacyFields(versions)[index];
  const fields = {};
  for (const row of versions.slice(0, index + 1))
    for (const change of row.patch) apply(fields, change);
  return fields;
}

function compact(versions) {
  if (!versions.length || versions[0].patch) return versions;
  const states = legacyFields(versions);
  return versions.map((row, index) => {
    const metadata = { ...row };
    for (const key of ["fields", "configuration", "changes", "reverse"]) delete metadata[key];
    return { ...metadata, patch: diff(states[index - 1] ?? {}, states[index]) };
  });
}

export function saveVersion(versions = [], recordFields, author, timestamp, restoredFrom) {
  const fields = JSON.parse(JSON.stringify(recordFields));
  const previous = versions.at(-1);
  const before = previous ? versionFields(versions, previous.number) : {};
  const patch = diff(before, fields);
  if (previous && !patch.length) return versions;
  const number = (previous?.number ?? 0) + 1;
  return [
    ...compact(versions),
    { number, author, timestamp, patch, ...(restoredFrom && { restoredFrom }) },
  ];
}
