import { rememberColumns } from "./party-focus.js";
import { wallet } from "./party-management.js";
import { amountUnits } from "../core/amount.js";
import { previewSplit, sliderAmount } from "../invoices/party-split-core.js";
import { sharedLines } from "../invoices/shared-quote-core.js";
import { sharedContext } from "./shared-context.js";
import { bindInvoiceSources } from "./invoice-sources.js";
import { observe, translate } from "./dialogs.js";
import { renderDialogContent } from "./templates/dom.js";
function changeSet(row, input, lines) {
  const slider = input.hasAttribute("data-share-slider");
  const changes = [];
  const fields = row.querySelectorAll("[data-share-amount]");
  for (const field of fields) {
    const index = Number(field.dataset.shareAmount);
    const term = lines[index];
    if (slider)
      field.value =
        field.dataset.empty === "true"
          ? 0
          : fields.length === 1
            ? input.valueAsNumber
            : sliderAmount(term, input.valueAsNumber, Number(input.max));
    const valid =
      amountUnits(field.value, term.precision) !== null && field.valueAsNumber <= term.amount;
    field.setAttribute("aria-invalid", String(!valid));
    if (!valid) return null;
    if (slider || input === field || field.valueAsNumber !== Number(field.defaultValue))
      changes.push({ index, amount: field.valueAsNumber });
  }
  return changes;
}

export function progress(slider) {
  const position =
    slider.hasAttribute("data-custom") || !Number(slider.max)
      ? 0
      : (100 * slider.valueAsNumber) / Number(slider.max);
  slider.style.setProperty("--progress", position + "%");
}

function displayPreview(row, editor, input) {
  const slider = row.querySelector("[data-share-slider]");
  const { custom, value: position, percent, middle } = editor.slider;
  slider.disabled = editor.slider.disabled;
  if (input !== slider) slider.value = position;
  slider.toggleAttribute("data-custom", custom);
  progress(slider);
  const shown = input === slider && !editor.single ? slider.value + "%" : percent;
  slider.setAttribute("aria-valuetext", shown);
  row.querySelector("[data-party-percent]").value = shown;
  row.querySelector("[data-slider-middle]").textContent = custom
    ? translate("Split.Proportional")
    : middle + (editor.single ? "" : "%");
  for (const [positionIndex, coin] of editor.coins.entries()) {
    const field = row.querySelectorAll("[data-share-amount]")[positionIndex];
    field.setAttribute("aria-invalid", String(coin.short));
    row.querySelectorAll("[data-balance]")[positionIndex].textContent =
      coin.hint + (coin.short ? " · " + coin.shortage : "");
  }
}

async function updateTable(entry, display, token) {
  const content = await renderDialogContent("party-allocation", display);
  if (entry.preview !== token || display.split.revision !== entry.record.revision) return;
  const table = entry.root.querySelector("[data-party-allocation]");
  const restore = rememberColumns(table);
  table.replaceChildren(...content.children);
  restore(table);
  bindInvoiceSources(table, entry.view.actingFor ?? game.user.id);
}

export function preview(entry, input) {
  const row = input.closest("[data-share-owner]");
  if (
    (entry.pending && entry.pending.type !== "adjust") ||
    (entry.preview && entry.preview.actorId !== row.dataset.shareOwner)
  ) {
    input.value = input.defaultValue;
    return;
  }
  const actorId = row.dataset.shareOwner;
  const changes = changeSet(row, input, sharedLines(entry.record));
  const next =
    changes && previewSplit(entry.record, actorId, changes, game.user.isGM ? wallet : undefined);
  const token = (entry.preview = {
    input,
    actorId,
    changes,
    valid: false,
    changed: !!next || entry.pending?.type === "adjust",
  });
  previewFeedback(entry, token, row, next);
}
function previewFeedback(entry, token, row, next) {
  const { actorId, input, changes } = token;
  entry.root.querySelector("[data-shared-error]").hidden = true;
  const feedback = entry.root.querySelector("[data-party-feedback]");
  const nextButton = entry.root.querySelector("footer .invoices-primary");
  if (nextButton) nextButton.disabled = true;
  if (!changes) {
    feedback.textContent = translate("Split.Invalid");
    return;
  }
  const display = sharedContext(next || entry.record, game.user, entry.view);
  const editor = display.split.selected.editors.find((actor) => actor.actorId === actorId);
  displayPreview(row, editor, input);
  token.valid = !editor.coins.some(
    (coin) => coin.short && changes.some((change) => change.index === coin.index),
  );
  if (nextButton && !next) nextButton.disabled = !token.valid || !!display.split.selected.issue;
  feedback.textContent = display.split.feedback;
  if (!token.changed && token.valid) entry.preview = null;
  observe(updateTable(entry, display, entry.preview));
}
