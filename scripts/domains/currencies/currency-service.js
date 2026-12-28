import { saveVersion } from "../../core/revisions.js";
import { definitionBaseline, normalizeCurrency } from "./tenders/definitions-core.js";
import { savedRates } from "./conversion/conversion-settings-core.js";

const MAX_CURRENCIES = 24;
const CHANGED = "CurrencySettingsChanged";
const FORBIDDEN = "Forbidden";

async function saveDefinitions(repository, owner, definitions, identities, baseline) {
  if (baseline !== undefined && baseline !== definitionBaseline(repository.definitions()))
    return CHANGED;

  const system = repository.system();
  const normalized = definitions?.map((entry) => normalizeCurrency(entry, system));

  if (!normalized || normalized.length > MAX_CURRENCIES || normalized.includes(null))
    return "InvalidDefinition";

  const setting = repository.read();
  const versions = structuredClone(setting.versions ?? {});
  const keys = identities ?? setting.ids ?? [];
  const ids = normalized.map((definition, index) => {
    const key = keys[index] ?? repository.makeId();

    versions[key] = saveVersion(versions[key], definition, owner.id, repository.now());

    return key;
  });

  await repository.store({ ...setting, definitions: normalized, versions, ids });

  return null;
}

/** Bind one GM session to the settings repository. Reads never normalize in place. */
export function createCurrencyService(repository) {
  const owner = repository.viewer();

  function current() {
    const viewer = repository.viewer();

    return owner.isGM && viewer.isGM && viewer.id === owner.id;
  }

  async function resetCurrencies() {
    if (!current()) return FORBIDDEN;
    await repository.clearLegacy();
    if (!current()) return FORBIDDEN;
    await repository.store({ versions: repository.read().versions ?? {} });

    return null;
  }

  async function saveReportingSettings(config, baseline) {
    if (!current()) return FORBIDDEN;
    if (JSON.stringify(repository.rates()) !== baseline) return CHANGED;

    const reporting = savedRates(config);

    if (!reporting) return "ReportingInvalid";
    await repository.store({ ...repository.read(), reporting });
  }

  function saveCurrencies(definitions, identities, baseline) {
    if (!current()) return FORBIDDEN;

    return saveDefinitions(repository, owner, definitions, identities, baseline);
  }

  return { current, saveCurrencies, resetCurrencies, saveReportingSettings };
}
