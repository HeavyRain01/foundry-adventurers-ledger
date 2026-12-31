import { currencyFields } from "../../domains/currencies/tenders/definitions-core.js";
import { bindPieces, readPieces, refreshPieces } from "./denominations.js";
import {
  supportsFractionalCurrency,
  hasCoinStorage,
  coinStorage,
} from "../../infrastructure/foundry/currency-setting.js";
import { currencyPathParts } from "../../domains/currencies/tenders/currency-paths-core.js";
import {
  isItemSource,
  COIN_UNITS,
  TENDER_MATCH,
} from "../../domains/currencies/tenders/tender-core.js";
import { bindCurrencySource } from "./currency-source.js";
import { bindCurrencyIcon } from "./currency-icon.js";
import { bindCurrencyPaths } from "./property-path.js";
import { observe, translate } from "../../infrastructure/foundry/client-messages.js";
import { renderDialogContent } from "../templates/dom.js";

const storageTypes = {
  actor: ["ActorField", "CurrencyActorPath", "CurrencyActorHelp", currencyPathParts],
  [TENDER_MATCH.SOURCE]: [
    "CurrencyItemStorage",
    "CurrencySource",
    "CurrencySourceHelp",
    isItemSource,
  ],
  [TENDER_MATCH.COIN]: [
    "PF2eCoin",
    "CurrencyCoinUnit",
    "CurrencyCoinHelp",
    (unit) => COIN_UNITS.includes(unit),
  ],
  [TENDER_MATCH.OWNED]: [
    "CurrencyOwned",
    "CurrencyOwned",
    "CurrencyOwnedHelp",
    (itemId) => /^[a-zA-Z0-9]{16}$/.test(itemId),
  ],
};

function storageType(kind) {
  const profile = kind === TENDER_MATCH.COIN && coinStorage();

  if (!profile) return storageTypes[kind];

  return [profile.label, "CurrencyCoinUnit", profile.help, profile.path];
}

export function storageLabel(kind) {
  return storageType(kind)[0];
}

function definitionFrom(form) {
  const { kind, label, storage, quantityPath, icon } = form.elements;
  const selector =
    kind.value === TENDER_MATCH.SOURCE ? form.elements.sourceUuid.value : storage.value.trim();
  const common = { label: label.value.trim(), ...(icon.value && { icon: icon.value }) };

  if (kind.value === "actor")
    return {
      ...common,
      kind: "actor",
      path: selector,
      denominations:
        form.elements.fractional.checked && !form.elements.fractional.disabled
          ? readPieces(form)
          : [],
    };

  return {
    ...common,
    kind: "item",
    match: { type: kind.value, value: selector },
    path: quantityPath.value.trim() || null,
  };
}

function updateFractionalOption(form) {
  const { kind, storage, fractional } = form.elements;
  const supported = supportsFractionalCurrency(kind.value, storage.value.trim());

  if (!supported) fractional.checked = false;
  fractional.disabled = !supported;
  refreshPieces(form);
  form.querySelector("[data-precision-hint]").textContent = translate(
    supported ? "FractionalHint" : "WholeCurrencyHint",
  );
}

function validate(form) {
  const { kind, label, storage, quantityPath } = form.elements;

  updateFractionalOption(form);

  const [, field, hint, valid] = storageType(kind.value);
  const expected = kind.value === TENDER_MATCH.COIN && coinStorage()?.path(storage.value.trim());

  form.querySelector("[data-storage-label]").textContent = translate(field);
  form.querySelector("[data-storage-help]").textContent = translate(
    kind.value === TENDER_MATCH.SOURCE ? "CurrencyIndividualItems" : hint,
  );
  form.querySelector("[data-currency-quantity]").hidden = kind.value === "actor";
  quantityPath.disabled = kind.value === "actor";
  label.setCustomValidity(label.value.trim() ? "" : translate("CurrencyNameRequired"));
  storage.disabled = kind.value === TENDER_MATCH.SOURCE;
  form.querySelector("[data-currency-storage]").hidden = storage.disabled;
  form.querySelector("[data-currency-source]").hidden = !storage.disabled;
  storage.setCustomValidity(valid(storage.value.trim()) ? "" : translate(hint));
  quantityPath.setCustomValidity(
    expected && expected !== quantityPath.value.trim()
      ? translate("CurrencyQuantityHelp") + " " + expected
      : !quantityPath.value.trim() || currencyPathParts(quantityPath.value.trim())
        ? ""
        : translate("CurrencyQuantityHelp"),
  );
}

function formContext(definition) {
  const fields = currencyFields(definition);
  const kinds = Object.entries(storageTypes)
    .filter(
      ([kind]) =>
        (kind !== TENDER_MATCH.OWNED || fields.kind === kind) &&
        (kind !== TENDER_MATCH.COIN || hasCoinStorage(kind) || fields.kind === kind),
    )
    .map(([kind]) => ({
      value: kind,
      label: translate(storageLabel(kind)),
      selected: fields.kind === kind,
    }));

  return {
    ...fields,
    storage: fields.kind === TENDER_MATCH.SOURCE ? "" : fields.storage,
    sourceUuid: fields.kind === TENDER_MATCH.SOURCE ? fields.storage : "",
    kinds,
    heading: translate(definition ? "CurrencyEdit" : "CurrencyNew"),
    submit: translate("RecordSaveChanges"),
  };
}

export async function currencyForm(definition, cancel, apply) {
  const content = await renderDialogContent("currency-form", formContext(definition));
  const form = content.querySelector("form");

  for (const button of content.querySelectorAll("[data-currency-cancel], [data-card-collection]"))
    button.onclick = cancel;
  bindValidationFeedback(form);
  bindPieces(form);
  form.oninput = () => validate(form);
  form.onchange = () => validate(form);

  const sourceValid = bindCurrencySource(form, bindCurrencyPaths(form));
  const save = () => {
    validate(form);
    if (sourceValid() && form.reportValidity())
      return apply({ ...definitionFrom(form), visible: definition?.visible });
  };

  form.onsubmit = (event) => {
    event.preventDefault();
    observe(save());
  };
  bindCurrencyIcon(form);
  validate(form);

  const snapshot = () => JSON.stringify([...new FormData(form)]);
  const initial = snapshot();

  return { content, save, changed: () => initial !== snapshot() };
}

function bindValidationFeedback(form) {
  form.addEventListener(
    "invalid",
    (event) => {
      event.target.setAttribute("aria-invalid", "true");
      form.querySelector("[data-currency-validation]").textContent = event.target.validationMessage;
    },
    true,
  );
  form.addEventListener("input", (event) => {
    event.target.removeAttribute("aria-invalid");
    form.querySelector("[data-currency-validation]").textContent = "";
  });
}
