function alertBox(form) {
  return form.querySelector("[data-custom-result], [data-catalog-result]");
}

export function updateDeliveryButton(form, button, blocked) {
  if (!button) return;
  const saving = button.hasAttribute("data-schedule-save");
  button.disabled = blocked || (saving && !form.elements.namedItem("actorId")?.value);
}

export function clearComposerError(form) {
  const alert = alertBox(form);
  if (alert) {
    alert.hidden = true;
    alert.textContent = "";
  }
  const host = form.closest("[data-transaction]") ?? form;
  for (const field of host.querySelectorAll("[data-compose-invalid]")) {
    delete field.dataset.composeInvalid;
    field.removeAttribute("aria-invalid");
  }
}

export function composerError(form, message, field) {
  clearComposerError(form);
  const alert = alertBox(form);
  if (alert) {
    alert.textContent = message;
    alert.hidden = false;
    alert.scrollIntoView({ block: "nearest" });
  }
  if (field) {
    field.dataset.composeInvalid = "";
    field.setAttribute("aria-invalid", "true");
    field.scrollIntoView({ block: "nearest" });
  }
}

export function checkComposerFields(form) {
  const field = [...form.elements].find((input) => input.willValidate && !input.validity.valid);
  if (!field) return true;
  composerError(form, field.validationMessage, field);
  field.focus();
  return false;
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
