import { interpolateDescription } from "../../core/description.js";
import { suggestedReminder } from "../../domains/notifications/reminder-format-core.js";
import { priceLines } from "../../domains/transactions/invoices/invoice-core.js";
import { observe, translate } from "../../infrastructure/foundry/client-messages.js";
import { renderDescriptions } from "../blocks/rich-description/descriptions.js";
import { bindDescriptionEditor } from "../compose/quotes/quote-description.js";

function renderMessage({ field, saved }, values) {
  const content = saved.firstElementChild.cloneNode(false);
  const format = field.dataset.descriptionFormat;

  content.dataset.descriptionFormat = format;
  content.textContent = interpolateDescription(field.value, values, format, true);
  saved.replaceChildren(content);
  observe(renderDescriptions(saved));
}

function syncControls(form, editing) {
  const controls = form.querySelectorAll(
    '[data-reminder-time], .form-footer [data-action="review"], .form-footer [data-action="send"]',
  );

  for (const control of controls) control.disabled = !editing.hidden;

  const custom = !!form.dataset.descriptionEdited;

  form.querySelector("[data-restore-suggestion]").hidden = !custom || !editing.hidden;

  const hint = form.querySelector("[data-suggestion-hint]");

  if (hint) hint.textContent = translate(custom ? "ReminderCustomHint" : "ReminderTimeHint");
}

export function bindReminderMessage(root, status, invoices, introduction) {
  const requiresPayment = invoices.every(({ snapshot }) => priceLines(snapshot).length > 0);
  const form = root.querySelector(".invoices-reminder-message").closest("form");
  const dates = Array.from(form.querySelectorAll("[data-reminder-time]"));
  const values = Object.fromEntries(
    dates.map((input) => [input.value, input.nextElementSibling.textContent]),
  );
  const editor = bindDescriptionEditor(form, refresh);
  const suggestion = (keys) =>
    suggestedReminder(status, keys, translate, requiresPayment, introduction);

  function refresh() {
    if (!form.dataset.descriptionEdited) {
      const keys = new Set(dates.filter((input) => input.checked).map((input) => input.value));

      editor.field.value = suggestion(keys);
      editor.field.dataset.descriptionFormat = "";
    }
    renderMessage(editor, values);
    syncControls(form, editor.editing);
  }

  editor.pencil.addEventListener("click", () => syncControls(form, editor.editing));
  for (const date of dates) date.addEventListener("change", refresh);
  form.querySelector("[data-restore-suggestion]").addEventListener("click", () => {
    delete form.dataset.descriptionEdited;
    refresh();
    editor.pencil.focus();
  });
  refresh();
}
