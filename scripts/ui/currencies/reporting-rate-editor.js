import { CURRENCY_DISPLAY } from "../../domains/reporting/report-options-core.js";
import {
  equation,
  readRate,
  bindPreview,
  previewDraft,
  previewFields,
} from "./conversion-preview.js";
import { leavePanel } from "../workspace/editor-guard.js";
import { reportingSettings } from "../../infrastructure/foundry/reporting-currencies.js";
import { switchReference } from "../../domains/currencies/conversion/conversion-settings-core.js";
import { rateParts } from "../../domains/currencies/conversion/rates-core.js";
import { displayChoices } from "../statistics/statistics-currency.js";
import { observe, translate } from "../../infrastructure/foundry/client-messages.js";
import { renderDialogContent } from "../templates/dom.js";

function validate(content, config) {
  let valid = Boolean(config.reference);
  const reference = content.querySelector('[name="reference"]');

  for (const input of content.querySelectorAll("[data-rate]")) {
    const invalid = Boolean(input.value.trim() && !rateParts(input.value));

    input.setAttribute("aria-invalid", String(invalid));
    input.closest("[data-equation]").querySelector("[data-rate-error]").hidden = !invalid;
    reference.options[Number(input.dataset.rate)].disabled = !rateParts(input.value);
    if (invalid) valid = false;
  }
  content.querySelector('[type="submit"]').disabled = !valid;
  reference.disabled = !valid;
}

function updateOptions(content, config) {
  const display = content.querySelector('[name="display"]');
  const choices = displayChoices(config.choices.filter((currency) => rateParts(currency.rate)));

  if (!choices.some((currency) => currency.key === config.display))
    config.display = CURRENCY_DISPLAY.SEPARATE;
  display.replaceChildren(
    ...choices.map(
      (currency) =>
        new Option(currency.label, currency.key, false, currency.key === config.display),
    ),
  );
}

function rateContent(config, editorId, preview) {
  const base = config.choices.find((currency) => currency.key === config.reference);
  const choices = config.choices.map((currency, index) => ({
    ...currency,
    ...equation(currency, base),
    errorId: editorId + "-rate-" + index,
    reference: currency.key === config.reference,
  }));
  const name = choices.find((currency) => currency.reference)?.label ?? "";
  const displays = displayChoices(choices).map((currency) => ({
    ...currency,
    selected: currency.key === config.display,
  }));

  return renderDialogContent("reporting-currency-settings", {
    choices,
    ...previewFields(preview),
    name,
    conversions: config.conversions,
    allowChange: config.allowChange,
    displays,
    heading: translate("ReportingValue", { name }),
  });
}

export async function rateEditor(close, saveRates) {
  const config = reportingSettings({ editing: true });
  const baseline = JSON.stringify(config);
  const editorId = crypto.randomUUID();
  const preview = previewDraft(config);
  const save = () => saveDraft(holder, config, baseline, close, saveRates);
  let holder;
  let revision = 0;

  async function render(focus) {
    const request = ++revision;
    const content = await rateContent(config, editorId, preview);

    if (request !== revision) return;
    if (holder) holder.replaceChildren(...content.children);
    else holder = content;
    bindEditor(holder, config, save, render);
    bindPreview(holder, config, preview);
    validate(holder, config);
    holder.querySelector(focus)?.focus();
  }

  await render('[name="display"]');

  return { content: holder, save, changed: () => JSON.stringify(config) !== baseline };
}

function bindEditor(content, config, save, render) {
  for (const button of content.querySelectorAll("[data-report-back], [data-card-collection]"))
    button.onclick = () => observe(leavePanel(content.closest("[data-manager-panel]")));
  content.querySelector('[name="display"]').onchange = (event) => {
    config.display = event.target.value;
  };
  content.querySelector('[name="reference"]').onchange = (event) => {
    switchReference(config, event.target.value);
    observe(render('[name="reference"]'));
  };
  content.querySelector("form").oninput = (event) => {
    if (event.target.matches("[data-exclude]")) {
      config.choices[Number(event.target.dataset.exclude)].excluded = event.target.checked;
      updateOptions(content, config);

      return;
    }

    const input = event.target.closest("[data-rate]");

    if (!input) return;
    config.choices[Number(input.dataset.rate)].rate = readRate(input);
    validate(content, config);
    updateOptions(content, config);
  };
  content.querySelector("form").onsubmit = (event) => {
    event.preventDefault();
    observe(save());
  };
}

async function saveDraft(content, config, baseline, close, saveRates) {
  const submit = content.querySelector('[type="submit"]');

  if (submit.disabled) return;
  submit.disabled = true;
  try {
    const response = await saveRates(config, baseline);

    if (!response) return;

    const { error } = response;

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
