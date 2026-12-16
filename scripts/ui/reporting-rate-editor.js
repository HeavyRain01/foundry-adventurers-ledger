import { leavePanel } from "./editor-guard.js";
import {
  reportingSettings,
  saveReportingSettings,
  switchReference,
} from "../invoices/reporting-currencies.js";
import { rateParts } from "../invoices/reporting-rates-core.js";
import { displayChoices } from "./statistics-currency.js";
import { observe, translate } from "./dialogs.js";
import { renderDialogContent } from "./templates/dom.js";

function validate(content, config) {
  let valid = Boolean(config.reference);
  const reference = content.querySelector('[name="reference"]');
  for (const input of content.querySelectorAll("[data-rate]")) {
    const invalid = Boolean(input.value.trim() && !rateParts(input.value));
    input.setAttribute("aria-invalid", String(invalid));
    input.nextElementSibling.hidden = !invalid;
    reference.options[Number(input.dataset.rate)].disabled = !rateParts(input.value);
    if (invalid) valid = false;
  }
  content.querySelector('[type="submit"]').disabled = !valid;
  reference.disabled = !valid;
}

function updateOptions(content, config) {
  const display = content.querySelector('[name="display"]');
  const choices = displayChoices(
    config.choices.filter(
      (currency) => rateParts(currency.rate) || currency.key === config.display,
    ),
  );
  if (!choices.some((currency) => currency.key === config.display)) config.display = "separate";
  display.replaceChildren(
    ...choices.map(
      (currency) =>
        new Option(currency.label, currency.key, false, currency.key === config.display),
    ),
  );
}

export async function rateEditor(close) {
  const config = reportingSettings();
  const baseline = JSON.stringify(config);
  const editorId = crypto.randomUUID();
  let holder;
  async function render(focus) {
    const choices = config.choices.map((currency, index) => ({
      ...currency,
      errorId: editorId + "-rate-" + index,
      reference: currency.key === config.reference,
    }));
    const name = choices.find((currency) => currency.reference)?.label ?? "";
    const displays = displayChoices(choices).map((currency) => ({
      ...currency,
      selected: currency.key === config.display,
    }));
    const content = await renderDialogContent("reporting-currency-settings", {
      choices,
      displays,
      heading: translate("ReportingValue", { name }),
    });
    if (holder) holder.replaceChildren(...content.children);
    else holder = content;
    bindEditor(holder, config, baseline, close, render);
    validate(holder, config);
    holder.querySelector(focus)?.focus();
  }
  await render('[name="display"]');
  return reportingDraft(holder, config, baseline, close);
}
function reportingDraft(holder, config, baseline, close) {
  return {
    content: holder,
    save: () => saveDraft(holder, config, baseline, close),
    changed: () => JSON.stringify(config) !== baseline,
  };
}

function bindEditor(content, config, baseline, close, render) {
  for (const button of content.querySelectorAll("[data-report-back], [data-card-collection]"))
    button.onclick = () => observe(leavePanel(content.closest("[data-manager-panel]")));
  content.querySelector('[name="display"]').onchange = (event) => {
    config.display = event.target.value;
  };
  content.querySelector('[name="reference"]').onchange = (event) => {
    switchReference(config, event.target.value);
    observe(render('[name="reference"]'));
  };
  content.oninput = (event) => {
    const input = event.target.closest("[data-rate]");
    if (!input) return;
    config.choices[Number(input.dataset.rate)].rate = input.value.trim();
    validate(content, config);
    updateOptions(content, config);
  };
  content.querySelector("form").onsubmit = (event) => {
    event.preventDefault();
    observe(saveDraft(content, config, baseline, close));
  };
}

async function saveDraft(content, config, baseline, close) {
  const submit = content.querySelector('[type="submit"]');
  if (submit.disabled) return;
  submit.disabled = true;
  try {
    const error = await saveReportingSettings(config, baseline);
    if (!error) {
      await close();
      return true;
    }
    content.querySelector("[data-report-error]").textContent = translate(error);
  } catch {
    content.querySelector("[data-report-error]").textContent = translate("CurrencySaveFailed");
  }
  validate(content, config);
}
