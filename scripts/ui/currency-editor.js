import {
  configuredCurrencies,
  resetCurrencies,
  saveCurrencies,
} from "../invoices/currency-setting.js";
import { dialog, reportError, translate } from "./dialogs.js";

function displayDefinition(definition) {
  const { kind, label, match, path } = definition;
  return {
    label,
    actor: kind === "actor",
    coin: match?.type === "pf2eCoin",
    source: match?.type === "source",
    storage: match?.value ?? path,
    quantityPath: kind === "item" ? path : null,
  };
}

function bindRows(element) {
  const templates = Array.from(element.querySelectorAll("template[data-currency-row]"));
  const rows = element.querySelector("[data-currency-rows]");
  const blank = templates.pop();
  function append(template) {
    const row = template.content.firstElementChild.cloneNode(true);
    row.querySelector("[data-currency-remove]").addEventListener("click", () => row.remove());
    rows.append(row);
  }
  for (const template of templates) append(template);
  element.querySelector("[data-currency-add]").addEventListener("click", () => append(blank));
}

function readDefinitions(form) {
  const values = new FormData(form);
  const labels = values.getAll("label");
  const storage = values.getAll("storage");
  const quantities = values.getAll("quantityPath");
  return values.getAll("kind").map((kind, index) => {
    const selector = storage[index].trim();
    const label = labels[index];
    if (kind === "actor") return { kind, label, path: selector };
    return {
      kind: "item",
      label,
      match: { type: kind, value: selector },
      path: quantities[index].trim() || null,
    };
  });
}

function editorButton(action, key, save) {
  return {
    action,
    label: translate(key),
    callback: async (event, button, application) => {
      try {
        const error = await save(button.form);
        if (error) return ui.notifications.warn(translate(error));
        await application.close();
      } catch (error) {
        reportError(error);
      }
    },
  };
}

export function openCurrencyEditor() {
  if (!game.user.isGM) return;
  const rows = [...configuredCurrencies().map(displayDefinition), { actor: true }];
  return dialog(
    "currencies",
    translate("ConfigureCurrencies"),
    { rows, pf2e: game.system.id === "pf2e" },
    [
      editorButton("defaults", "RestoreDefaults", resetCurrencies),
      editorButton("save", "Save", (form) => saveCurrencies(readDefinitions(form))),
    ],
    {
      position: { width: 580 },
      form: { closeOnSubmit: false },
      render: (event, application) => bindRows(application.element),
    },
  );
}
