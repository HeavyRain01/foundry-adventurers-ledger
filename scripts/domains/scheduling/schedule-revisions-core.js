import { saveVersion, versionFields } from "../../core/revisions.js";

function configuration(record) {
  const { name, quote, quotes, recipients, days, timer, source, cancelled } = record;

  return structuredClone({ name, quote, quotes, recipients, days, timer, source, cancelled });
}

export function initialSchedule(record, author, timestamp) {
  return {
    ...record,
    revisions: saveVersion([], configuration(record), author, timestamp),
  };
}

export function revisedSchedule(record, changes, author, timestamp) {
  const next = { ...record, ...changes };
  const before = configuration(record);
  const after = configuration(next);

  if (stableConfiguration(before) === stableConfiguration(after)) return null;

  const versions = record.revisions ?? [{ number: 1, baseline: true, configuration: before }];
  const revisions = saveVersion(versions, after, author, timestamp);

  return { ...next, revisions, revision: (record.revision ?? 0) + 1 };
}

function stableConfiguration(configuration) {
  return JSON.stringify(configuration, (key, field) => {
    if (!field || typeof field !== "object" || Array.isArray(field)) return field;

    return Object.fromEntries(
      Object.entries(field).sort(([left], [right]) => left.localeCompare(right)),
    );
  });
}

export function scheduleAtRevision(record, number) {
  if (!number) return record;

  const version = versionFields(record.revisions ?? [], number);

  if (version) return { ...record, ...configuration(version), revisionNumber: number };

  return !record.revisions && number === 1 ? record : null;
}
