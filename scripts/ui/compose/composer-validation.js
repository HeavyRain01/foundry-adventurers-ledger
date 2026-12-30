import { TIMING_CHANGED } from "../scheduling/schedule-events.js";
import { sharedDraftErrors } from "../shared/shared-validation.js";
import { checkQuoteItems } from "./quotes/quote-item-input.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";
import { invoiceTerms } from "./composer.js";
import { validAmount } from "../../core/amount.js";

function alertBox(form) {
  return form.querySelector("[data-custom-result], [data-catalog-result]");
}

export function updateDeliveryButton(form, button, blocked) {
  if (!button) return;

  const saving = button.hasAttribute("data-schedule-save");

  button.disabled =
    blocked ||
    !!form.closest("[data-shared-mode]") ||
    (saving && !form.elements.namedItem("actorId")?.value);
}

export function displayErrors(form, errors, focus) {
  const box = alertBox(form);
  const host = form.closest("[data-transaction]") ?? form;

  for (const field of host.querySelectorAll("[data-compose-invalid]")) {
    delete field.dataset.composeInvalid;
    if (!field.validity?.customError) field.removeAttribute("aria-invalid");
  }
  for (const { fields } of errors)
    for (const field of fields) {
      if (!field) continue;
      field.dataset.composeInvalid = "";
      field.setAttribute("aria-invalid", "true");
    }
  box.textContent = errors.map(({ message }) => "•  " + message).join("\n");
  box.hidden = !errors.length;
  if (!focus || !errors.length) return;
  if (!form.dispatchEvent(new CustomEvent("invoicesErrors", { detail: errors, cancelable: true })))
    return;

  const first = errors[0].fields[0];
  const target = first?.matches("[data-recipient-picker]")
    ? host.querySelector("[data-recipient-status]")
    : first?.matches("input,select,textarea,button,[tabindex]")
      ? first
      : first?.querySelector("input:not(:disabled),button:not(:disabled)");

  target?.focus({ preventScroll: true });
  box.scrollIntoView({ block: "nearest" });
}

export function composerError(form, message, field) {
  displayErrors(form, [{ message, fields: [field] }], true);
}

function fieldError(input, form) {
  if (!input.willValidate) return;

  const parameter = input.name?.startsWith("input.") && input.name.slice(6);

  if (parameter && input.value.trim() && input.validity.valid) {
    const references = form.querySelectorAll(
      '[data-quote-parameter="' + CSS.escape(parameter) + '"]',
    );
    const fractional = (row) => Number(row.dataset.precision) || 0;
    const invalid = [...references].find((row) => !validAmount(input.value, fractional(row)));

    if (invalid)
      return translate(fractional(invalid) ? "FractionalError" : "WholeAmountError", {
        label: parameter,
      });
  }
  if (input.validity.valid && !(parameter && !input.value.trim())) return;
  if (input.name === "title") return translate("MissingTransactionName");

  const label =
    parameter ||
    input.closest("[data-rewards], [data-catalog-prices]")?.querySelector("h3")?.textContent.trim();
  const reason = input.validationMessage || translate("CatalogInvalidInputs");

  return label ? label + " — " + reason : reason;
}

function checkTerms(form, errors) {
  const { selections, rewardSelections } = invoiceTerms(form);

  if (!selections.length && !rewardSelections.length)
    errors.push({
      message: translate("MissingTransactionTerms"),
      fields: [form.querySelector("[data-catalog-prices]"), form.querySelector("[data-rewards]")],
    });
}

export function collectErrors(form, services, quiet = false) {
  const errors = [];
  const host = form.closest("[data-transaction]");

  if (host?.dataset.sharedMode) errors.push(...sharedDraftErrors(form, invoiceTerms(form)));
  else if (!form.elements.namedItem("actorId")?.value)
    errors.push({
      message: translate("RecipientRequired"),
      fields: [form.querySelector("[data-recipient-picker]")],
    });
  for (const input of form.elements) {
    const message = fieldError(input, form);

    if (message) errors.push({ message, fields: [input] });
  }

  const slot = form.querySelector("[data-custom-table-slot]");

  if (
    slot &&
    form.querySelector("textarea[name=description]").value.includes("{{rollTable}}") &&
    !slot.querySelector("[data-custom-table-result]:not([hidden])")
  )
    errors.push({ message: translate("QuoteTableMissing"), fields: [slot] });
  checkQuoteItems(form, errors, quiet);
  checkTerms(form, errors);

  const schedule = services.readSchedule();

  if (schedule.error)
    errors.push({
      message: translate(schedule.error),
      fields: [host.querySelector("[data-schedule-editor]")],
    });

  return errors;
}

export function composerValidation(form, services) {
  function check(focus = true) {
    if (!form.isConnected || (!focus && alertBox(form).hidden)) return false;

    const errors = collectErrors(form, services);

    displayErrors(form, errors, focus);

    return !errors.length;
  }

  form.addEventListener(TIMING_CHANGED, () => check(false));

  return check;
}

export function quoteErrorField(form, error) {
  if (/Reward/.test(error)) return form.querySelector("[data-rewards]");
  if (/Table/.test(error))
    return form.querySelector(
      "[data-custom-table-slot], [data-service-inputs]:not([hidden]) [data-quote-table]",
    );
  if (/Recipient/.test(error)) return form.querySelector("[data-recipient-picker]");
  if (/Description/.test(error)) return form.querySelector("[data-quote-description]");

  return form.querySelector("[data-catalog-prices]");
}
