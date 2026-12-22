import { currencySystem } from "../invoices/currency-system.js";
import { bindPieces, readPieces, refreshPieces } from "./denominations.js";
import { supportsFractionalCurrency } from "../invoices/currency-setting.js";
import { currencyPathParts } from "../invoices/invoice-core.js";
import { isItemSource, PF2E_COIN_UNITS } from "../invoices/tender-core.js";
import { bindCurrencySource } from "./currency-source.js";
import { bindCurrencyIcon } from "./currency-icon.js";
import { bindCurrencyPaths } from "./property-path.js";
import { observe, translate } from "./dialogs.js";
import { renderDialogContent } from "./templates/dom.js";

const storageTypes = {
  actor: ["ActorField", "CurrencyActorPath", "CurrencyActorHelp", currencyPathParts],
  source: ["CurrencyItemStorage", "CurrencySource", "CurrencySourceHelp", isItemSource],
  pf2eCoin: [
    "PF2eCoin",
    "CurrencyCoinUnit",
    "CurrencyCoinHelp",
    (unit) => PF2E_COIN_UNITS.includes(unit),
  ],
  owned: [
    "CurrencyOwned",
    "CurrencyOwned",
    "CurrencyOwnedHelp",
    (itemId) => /^[a-zA-Z0-9]{16}$/.test(itemId),
  ],
};

export function currencyFields(definition = {}) {
  return {
    kind: definition.match?.type ?? "actor",
    label: definition.label ?? "",
    storage: definition.match?.value ?? definition.path ?? "",
    quantityPath: definition.kind === "item" ? (definition.path ?? "") : "",
    fractional: !!definition.precision,
    visible: definition.visible,
    pieces:
      definition.denominations ??
      (definition.precision === 2 ? [{ name: "1/100", value: 0.01 }] : []),
    icon: definition.icon ?? "",
  };
}

function definitionFrom(form) {
  const { kind, label, storage, quantityPath, icon } = form.elements;
  const selector = kind.value === "source" ? form.elements.sourceUuid.value : storage.value.trim();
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
  const [, field, hint, valid] = storageTypes[kind.value];
  form.querySelector("[data-storage-label]").textContent = translate(field);
  form.querySelector("[data-storage-help]").textContent = translate(
    kind.value === "source" ? "CurrencyIndividualItems" : hint,
  );
  form.querySelector("[data-currency-quantity]").hidden = kind.value === "actor";
  quantityPath.disabled = kind.value === "actor";
  label.setCustomValidity(label.value.trim() ? "" : translate("CurrencyNameRequired"));
  storage.disabled = kind.value === "source";
  form.querySelector("[data-currency-storage]").hidden = storage.disabled;
  form.querySelector("[data-currency-source]").hidden = !storage.disabled;
  storage.setCustomValidity(valid(storage.value.trim()) ? "" : translate(hint));
  quantityPath.setCustomValidity(
    !quantityPath.value.trim() || currencyPathParts(quantityPath.value.trim())
      ? ""
      : translate("CurrencyQuantityHelp"),
  );
}

function formContext(definition) {
  const fields = currencyFields(definition);
  const kinds = Object.entries(storageTypes)
    .filter(
      ([kind]) =>
        (kind !== "owned" || fields.kind === kind) &&
        (kind !== "pf2eCoin" ||
          currencySystem().definitions.some((entry) => entry.match?.type === kind) ||
          fields.kind === kind),
    )
    .map(([kind, [label]]) => ({
      value: kind,
      label: translate(label),
      selected: fields.kind === kind,
    }));
  return {
    ...fields,
    storage: fields.kind === "source" ? "" : fields.storage,
    sourceUuid: fields.kind === "source" ? fields.storage : "",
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
