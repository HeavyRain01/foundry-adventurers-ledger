import { PARAMETER_NAME } from "../../../domains/catalog/catalog-core.js";

const linkedParameters = new WeakMap();

export function bindOverrideParameters(editor, parameters) {
  linkedParameters.set(editor.querySelector(".invoices-terms-override-editor"), parameters);
  for (const picker of editor.querySelectorAll("[data-item-picker]"))
    picker.dispatchEvent(new Event("refreshItems"));
}

export function bindQuoteParameters(root, parameters) {
  linkedParameters.set(root, parameters);
}

function serviceOptions(service) {
  return Array.from(
    service.querySelectorAll("[data-catalog-parameters] .invoices-service-input"),
    (row) => ({
      name: row.querySelector('[name="parameterName"]').value.trim(),
      type: row.querySelector('[name="parameterType"]').value,
    }),
  );
}

function quoteOptions(form) {
  const dates = form.querySelectorAll("[data-reminder-time]");

  if (dates.length)
    return Array.from(dates, (field) => ({
      name: field.value,
      preview: field.nextElementSibling.textContent,
    }));

  const fields = form.querySelectorAll('[data-service-inputs]:not(:disabled) [name^="input."]');
  const tables = form.querySelectorAll(
    "[data-service-inputs]:not(:disabled) [data-input-name], [data-custom-table-result]:not([hidden]) [data-input-name]",
  );

  return [
    ...Array.from(fields, (field) => ({
      name: field.name.slice(6),
      type: field.hasAttribute("data-item-value")
        ? "item"
        : field.matches("select")
          ? "choice"
          : field.type,
    })),
    ...Array.from(tables, (row) => ({ name: row.dataset.inputName, type: "rollTable" })),
  ];
}

export function inputOptions(editor, query) {
  const service = editor.closest(".invoices-service-form");
  const linked = linkedParameters.get(
    editor.closest(".invoices-terms-override-editor, .invoices-transaction-terms"),
  );
  const options =
    linked ?? (service ? serviceOptions(service) : quoteOptions(editor.closest("form")));
  const seen = new Set();

  return options.filter(({ name }) => {
    if (!PARAMETER_NAME.test(name) || seen.has(name)) return false;
    seen.add(name);

    return name.toLowerCase().includes(query.toLowerCase());
  });
}

export function tokenAtSelection({ selection }) {
  const { empty, $from: cursor } = selection;

  if (!empty || !cursor.parent.isTextblock) return null;

  const before = cursor.parent.textBetween(0, cursor.parentOffset, "", "\uFFFC");
  const match = /\{\{([a-zA-Z0-9_]*)$/.exec(before);

  if (!match) return null;

  const after = cursor.parent.textBetween(
    cursor.parentOffset,
    cursor.parent.content.size,
    "",
    "\uFFFC",
  );
  const suffix = /^(?:[a-zA-Z0-9_]*\}\}|\})/.exec(after)?.[0] ?? "";

  return { query: match[1], from: cursor.pos - match[0].length, to: cursor.pos + suffix.length };
}
