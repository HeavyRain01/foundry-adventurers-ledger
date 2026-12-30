import { buildRecords, priceSlots, STARTER_KIND } from "./preset-core.js";
import {
  catalogSignature,
  conflicts,
  IMPORT_RESULT,
  nameMatches,
  reserveIds,
} from "./review-core.js";

function planFor(repository, model, entries) {
  const { preset, draft, dictionaries } = model;
  const { language, profile, currency, mapping, names } = draft;
  const slots = priceSlots(repository.options(preset), profile, currency);

  if (!slots || catalogSignature(entries) !== catalogSignature(model.entries)) return null;
  if (conflicts(preset, dictionaries[language], draft, entries).some((row) => row.invalid))
    return null;

  const ids = reserveIds(preset, mapping, repository.allocate);

  return {
    version: preset.version,
    language,
    profile,
    currency,
    mapping,
    names,
    slots,
    ids,
    done: [],
  };
}

function verify(repository, plan, preset, entries) {
  const available = priceSlots(repository.options(preset), plan.profile, plan.currency);

  if (
    !repository.isGM() ||
    plan.version !== preset.version ||
    JSON.stringify(available) !== JSON.stringify(plan.slots)
  )
    throw Error("Starter settings changed");
  for (const categoryId of Object.values(plan.mapping))
    if (
      categoryId &&
      !entries.some((row) => row.kind === STARTER_KIND.CATEGORY && row.id === categoryId)
    )
      throw Error("Category unavailable");
}

async function writeRows(repository, model, plan, progress) {
  const rows = buildRecords(model.preset, model.dictionaries[plan.language], plan);

  plan.total = rows.length;
  verify(repository, plan, model.preset, repository.entries());
  if (!repository.state()) await repository.persist(plan);
  for (const row of rows) {
    const entries = repository.entries();

    verify(repository, plan, model.preset, entries);

    const exists = entries.some((record) => record.id === row.id && record.kind === row.entry.kind);

    if (!exists) {
      if (
        plan.done.includes(row.key) ||
        nameMatches(entries, row.entry.kind, row.entry.name).length
      )
        throw Error("Import destination changed");
      await repository.create(row);
    }
    if (!plan.done.includes(row.key)) {
      plan.done.push(row.key);
      await repository.persist(plan);
    }
    progress(plan.done.length, rows.length);
  }
  await repository.initialize();
  await repository.persist({ ...plan, complete: true });

  return IMPORT_RESULT.SUCCESS;
}

async function run(repository, model, progress, label) {
  let outcome = IMPORT_RESULT.BUSY;

  if (!repository.isGM()) return outcome;
  await repository.lock(label, async () => {
    const saved = repository.state();

    if (saved?.complete) {
      outcome = IMPORT_RESULT.INSTALLED;

      return;
    }
    if (saved && !model.saved) {
      outcome = IMPORT_RESULT.RETRY;

      return;
    }
    if (!repository.isGM()) return;

    const plan = saved ?? planFor(repository, model, repository.entries());

    if (!plan) {
      outcome = IMPORT_RESULT.CHANGED;

      return;
    }
    outcome = await writeRows(repository, model, plan, progress);
  });

  return outcome;
}

/** One invitation per authoritative client. Revalidate each reserved write under the world lock. */
export function createStarterService(repository) {
  let seen = false;

  return {
    invite() {
      if (seen || !repository.isAuthority()) return false;
      seen = true;

      return !repository.state()?.complete && !repository.dismissed();
    },
    dismiss: () => repository.isGM() && repository.dismiss(),
    state: repository.state,
    load: repository.load,
    options: repository.options,
    entries: repository.entries,
    run: (...args) => run(repository, ...args),
  };
}
