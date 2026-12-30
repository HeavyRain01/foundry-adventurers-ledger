import { listboxCommand } from "../../../input/native-controls.js";
import { adjustmentShade, validAdjustment } from "../../../core/adjustments.js";
import { translate } from "../../../infrastructure/foundry/client-messages.js";

export function signedPercent(percentage) {
  return (percentage > 0 ? "+" : percentage < 0 ? "−" : "") + Math.abs(percentage) + "%";
}

export function adjustmentFields(form) {
  const root = form.querySelector("[data-adjustments]");

  if (!root || root.hidden) return {};

  const adjustments = {};

  for (const panel of root.querySelectorAll("[data-adjustment]")) {
    const percent = Number(panel.dataset.value);
    const items = panel.querySelector("[data-include-items]").checked;

    if (percent || items || root.hasAttribute("data-quote-adjustments"))
      adjustments[panel.dataset.adjustment] = { percent, items };
  }

  return Object.keys(adjustments).length ? { adjustments } : {};
}

function paint(panel, percentage, commit) {
  const input = panel.querySelector("[data-percent]");
  const range = panel.querySelector("[data-slider]");
  const invalid = !validAdjustment(percentage);

  input.setCustomValidity(invalid ? translate("Adjust.Invalid") : "");
  input.setAttribute("aria-invalid", String(invalid));
  panel.querySelector("[data-adjustment-error]").hidden = !invalid;
  if (invalid) return;

  const signed = signedPercent(percentage);

  panel.dataset.value = String(percentage);
  panel.dataset.shade = adjustmentShade(percentage);
  panel.querySelector("[data-manual]").hidden = percentage <= 100;
  range.value = String(Math.min(percentage, 100));
  range.setAttribute("aria-valuetext", signed);

  const end = 50 + Number(range.value) / 2;

  panel.style.setProperty("--adjust-from", Math.min(end, 50) + "%");
  panel.style.setProperty("--adjust-to", Math.max(end, 50) + "%");
  if (commit) input.value = signed;
}

function readValue(input) {
  const raw = input.value.trim().replace("−", "-").replace(/%$/, "");

  return /^[+-]?\d+$/.test(raw) ? Number(raw) : NaN;
}

function bindNumber(panel, input, update) {
  let previous;

  input.addEventListener("focus", () => {
    previous = Number(panel.dataset.value);
    input.select();
  });
  input.addEventListener("input", () => update(readValue(input), false));
  input.addEventListener("change", () => update(readValue(input), true));
  input.addEventListener("keydown", (event) => {
    const action = listboxCommand(event);

    if (action !== "accept" && action !== "close") return;
    event.preventDefault();
    event.stopPropagation();

    const cancel = action === "close";
    const percentage = cancel ? previous : readValue(input);

    update(percentage, true);
    if (validAdjustment(percentage)) previous = Number(panel.dataset.value);
    panel.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

function bindSide(panel, refresh, preset) {
  const input = panel.querySelector("[data-percent]");
  const range = panel.querySelector("[data-slider]");
  const items = panel.querySelector("[data-include-items]");

  function update(percentage, commit = true) {
    const changed = validAdjustment(percentage) && percentage !== Number(panel.dataset.value);

    paint(panel, percentage, commit);
    refresh?.(changed);
  }

  bindNumber(panel, input, update);
  for (const event of ["input", "change"])
    range.addEventListener(event, () => update(Number(range.value)));
  items.addEventListener("input", () => refresh?.(true));
  panel.querySelector("[data-reset-percent]").addEventListener("click", () => {
    const base = preset?.(panel.dataset.adjustment);

    if (base) items.checked = Boolean(base.items);
    paint(panel, base?.percent ?? 0, true);
    refresh?.(true);
    panel.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

export function bindAdjustments(root, refresh, preset) {
  const panels = root.querySelectorAll("[data-adjustment]");

  for (const panel of panels) bindSide(panel, refresh, preset);

  return (settings) => {
    for (const panel of panels) {
      const percentage = settings?.[panel.dataset.adjustment];

      paint(panel, percentage?.percent ?? 0, true);
      showPreset(panel, preset?.(panel.dataset.adjustment));
      panel.querySelector("[data-include-items]").checked = Boolean(percentage?.items);
    }
  };
}

function showPreset(panel, setting) {
  const label = panel.querySelector("[data-adjustment-preset]");

  if (!label || !setting) return;

  const source = translate("Adjust." + setting.origin) + " " + signedPercent(setting.percent);

  label.textContent = source;
  label.title = source;
}
