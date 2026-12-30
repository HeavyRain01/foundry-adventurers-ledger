import { listboxCommand } from "../../../input/native-controls.js";
import { itemLink } from "../../../domains/catalog/services/item-inputs-core.js";
import { resolveDrawDescription } from "../../../infrastructure/foundry/quotes/table-description.js";
import {
  activateEditor,
  readDescription,
  renderDescriptions,
} from "../../blocks/rich-description/descriptions.js";
import { observe, translate } from "../../../infrastructure/foundry/client-messages.js";
import { quoteDraws } from "./quote-table-inputs.js";

function previewInputs(form, draws) {
  const inputs = new Map();
  const fields = form.querySelectorAll('[data-service-inputs]:not(:disabled) [name^="input."]');

  for (const field of fields) {
    if (field.hasAttribute("data-item-value") && !field.dataset.itemName) {
      inputs.set(
        field.name.slice(6),
        translate("ItemInputPlaceholder", { name: field.name.slice(6) }),
      );
      continue;
    }

    const text = field.dataset.itemName
      ? itemLink({ uuid: field.value, name: field.dataset.itemName })
      : field.value.trim();

    if (text) inputs.set(field.name.slice(6), field.type === "number" ? Number(text) : text);
  }
  for (const [key, draw] of Object.entries(draws)) if (draw.value) inputs.set(key, draw.value);

  return Object.fromEntries(inputs);
}

function refreshDescription(form, field, target) {
  syncTableHint(form, field);

  const format = field.dataset.descriptionFormat;
  const content = target.firstElementChild.cloneNode(false);
  const draws = quoteDraws(form);
  const resolved = resolveDrawDescription(
    field.value,
    previewInputs(form, draws),
    format,
    draws,
    true,
  );

  content.dataset.descriptionFormat = resolved.descriptionFormat ?? "";
  content.textContent = resolved.description;
  if (!field.value.trim() && target.dataset.placeholder) {
    delete content.dataset.descriptionFormat;
    content.textContent = target.dataset.placeholder;
  }
  target.replaceChildren(content);
  observe(renderDescriptions(target));
}

function syncTableHint(form, field) {
  const hint = form.querySelector("[data-custom-table-hint]");

  if (!hint) return;

  const editor = form.querySelector("[data-invoice-description]");
  const template = editor?.value ?? field.value;

  hint.hidden =
    form.querySelector("[data-custom-table-result]").hidden || template.includes("{{rollTable}}");
}

export function bindQuoteDescription(form) {
  const refresh = () => refreshDescription(form, field, saved);
  const { field, saved, close } = bindDescriptionEditor(form, refresh);

  form.addEventListener("input", () => queueMicrotask(refresh));
  form.addEventListener("change", refresh);

  return (source) => {
    field.value = source?.text ?? "";
    field.dataset.descriptionFormat = source?.format ?? "";
    close();
  };
}

export function bindDescriptionEditor(form, refresh) {
  const section = form.querySelector(".invoices-quote-description");
  const field = section.querySelector("textarea");
  const saved = section.querySelector("[data-description-saved]");
  const editing = section.querySelector("[data-description-editing]");
  const pencil = section.querySelector("[data-description-edit]");

  function close() {
    section.querySelector("[data-invoice-description]")?.remove();
    editing.hidden = true;
    pencil.hidden = saved.hidden = false;
    field.disabled = field.hidden = false;
    refresh();
  }

  bindEditActions({ form, section, field, saved, editing, pencil, close });

  return { field, saved, close, pencil, editing };
}

function cancelOnEscape(editing, finish) {
  editing.addEventListener(
    "keydown",
    (event) => {
      if (event.defaultPrevented || event.isComposing || listboxCommand(event) !== "close") return;
      // The nested suggestion menu handles Escape on the editor itself.
      if (editing.querySelector("[data-input-suggestions]:popover-open")) return;
      event.preventDefault();
      event.stopPropagation();
      finish(false);
    },
    { capture: true },
  );
}

function bindEditActions({ form, section, field, saved, editing, pencil, close }) {
  const notify = () => section.dispatchEvent(new Event("input", { bubbles: true }));

  pencil.addEventListener("click", () => {
    openEditor(section, field, saved, editing, pencil);
    notify();
  });

  function finish(save) {
    if (save) {
      const { description, descriptionFormat } = readDescription(section);

      field.value = description;
      field.dataset.descriptionFormat = descriptionFormat ?? "";
      form.dataset.descriptionEdited = "true";
    }
    close();
    pencil.focus();
    notify();
  }

  cancelOnEscape(editing, finish);

  section.addEventListener("save", (event) => {
    if (!event.target.matches("[data-invoice-description]") || !event.target.isConnected) return;
    event.preventDefault();
    finish(true);
  });
  section.querySelector("[data-description-save]").addEventListener("click", () => finish(true));
  section.querySelector("[data-description-cancel]").addEventListener("click", () => finish(false));
}

function openEditor(section, field, saved, editing, pencil) {
  pencil.hidden = saved.hidden = true;
  editing.hidden = false;
  activateEditor(field, null, field.dataset.descriptionFormat === "html");
  section
    .querySelector("[data-invoice-description]")
    .addEventListener("open", (event) => event.target.querySelector("[contenteditable]")?.focus(), {
      once: true,
    });
}
