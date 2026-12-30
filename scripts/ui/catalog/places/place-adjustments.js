import { selectedTerms } from "../../../domains/transactions/quotes/adjustment-core.js";
import { linkedVariations } from "../../../domains/catalog/places/place-variations-core.js";
import { adjustmentFields, bindAdjustments } from "../../blocks/term-editor/term-adjustment.js";
import {
  placePreview,
  previewText,
  previewColumns,
} from "../../compose/quotes/adjustment-preview.js";

import { translate } from "../../../infrastructure/foundry/client-messages.js";

function selections(state, body) {
  const groups = body.querySelectorAll(".invoices-place-service-group");

  return state.rows.flatMap((row, position) => {
    const targets = groups[position].querySelectorAll("[data-adjusted-terms]");
    let index = 0;
    const { attachment, overrides } = row;
    const service = state.entries.find((entry) => entry.id === attachment.serviceId);

    if (!service) {
      for (const target of targets) target.remove();

      return [];
    }

    return [undefined, ...linkedVariations(state.entries, row)].flatMap((variant) => {
      const placeVariant = variant && overrides.find((record) => record.variantId === variant.id);

      if (placeVariant?.excluded) return [];

      return [
        { selection: { service, attachment, variant, placeVariant }, target: targets[index++] },
      ];
    });
  });
}

function updateRow({ target, preview }, only) {
  const toggle = target.querySelector("[data-term-breakdown]");
  const open = toggle.getAttribute("aria-expanded") === "true";
  let extra = 0;

  for (const { side, lines, differences, fixed } of preview) {
    const output = target.querySelector("[data-adjusted-" + side + "]");
    const shown = only ? differences : lines;

    output.parentElement.hidden = only && !shown.length;

    const text = previewText(shown, side, open ? shown.length : 2);

    output.textContent = (fixed ? translate("Adjust.Fixed") + " · " : "") + text;
    output.classList.toggle("invoices-adjusted-terms__fixed", fixed);
    extra += Math.max(0, shown.length - 2);
  }
  toggle.hidden = !extra;
  toggle.textContent = open
    ? translate("Adjust.Fewer")
    : translate("Adjust.Show", { count: extra });
}

function disclosure(state) {
  const buttons = Array.from(
    state.host.querySelectorAll(
      ".invoices-place-service-group:not([hidden]) [data-place-disclosure]",
    ),
  );
  const closed = buttons.filter((entry) => entry.getAttribute("aria-expanded") !== "true");
  const button = state.expand;

  button.hidden = !buttons.length;
  button.querySelector("span").textContent = translate(
    closed.length ? "Adjust.Expand" : "Adjust.Collapse",
  );
  button.title = button.ariaLabel = button.querySelector("span").textContent;
  button.querySelector("i").className = closed.length
    ? "fa-solid fa-angles-down"
    : "fa-solid fa-angles-up";

  return { buttons, closed };
}

function toggleAll(state, expand) {
  const { buttons, closed } = disclosure(state);

  state.toggling = true;
  for (const button of closed.length || expand ? closed : buttons) button.click();
  state.toggling = false;
  disclosure(state);
}

export function bindPlaceAdjustments(state, form, body) {
  const root = body.querySelector("[data-adjustments]");

  state.expand = body.querySelector("[data-expand-services]");
  state.expand.addEventListener("click", () => toggleAll(state, false));
  state.host.addEventListener("click", (event) => {
    if (!state.toggling && event.target.closest("[data-place-disclosure]")) disclosure(state);

    const more = event.target.closest("[data-term-breakdown]");

    if (!more) return;
    more.setAttribute("aria-expanded", String(more.getAttribute("aria-expanded") !== "true"));
    state.paint();
  });

  const refresh = (expand) => {
    form.querySelector('button[type="submit"]').disabled = !!root.querySelector(":invalid");
    state.paint?.();
    if (expand) toggleAll(state, true);
  };

  bindAdjustments(root, refresh)(state.place.adjustments);
  state.controls = root;
  state.filters = body.querySelector("[data-attachment-filters]");
  state.empty = body.querySelector("[data-filter-empty]");

  const input = state.filters.querySelector('input[type="search"]');

  input.placeholder = translate("Adjust.SearchShort");
  state.filters.addEventListener("input", () => {
    state.paint?.();
    toggleAll(state, true);
  });
}

function displayGroup(group, query, only, previews) {
  const cards = group.querySelectorAll("[data-place-service-row]");
  const matches = (card) =>
    card.querySelector("strong").textContent.trim().toLocaleLowerCase().includes(query);
  const parentMatch = matches(cards[0]);
  let visible = false;

  for (const [index, card] of cards.entries()) {
    const target = index
      ? card.querySelector("[data-adjusted-terms]")
      : group.querySelector("[data-place-variations] > [data-adjusted-terms]");
    const row = previews.get(target);
    const show =
      (parentMatch || matches(card)) &&
      (!only || row?.preview.some((side) => side.differences.length));

    if (index) card.hidden = !show;
    if (row) {
      target.hidden = !show;
      if (show) updateRow(row, only);
    }
    if (show) visible = true;
  }
  group.hidden = !visible;

  return visible;
}

function filterRows(state, rows, groups) {
  const settings = adjustmentFields(state.controls.parentElement).adjustments;
  const query = state.filters.querySelector("input[type=search]").value.trim().toLocaleLowerCase();
  const previews = new Map();

  for (const row of rows) {
    row.preview = placePreview(row.selection, row.columns, settings);
    previews.set(row.target, row);
  }

  const active = Object.values(settings ?? {}).some((setting) => setting.percent);
  const only = active && state.filters.querySelector("[data-changes-only]").checked;
  const count = groups.filter((group) => displayGroup(group, query, only, previews)).length;

  state.filters.hidden = !groups.length;
  state.empty.hidden = !groups.length || !!count;
  state.empty.textContent = translate(query ? "Adjust.NoMatch" : "Adjust.NoChange");
  disclosure(state);
}

export async function preparePreviews(state, body) {
  const groups = Array.from(body.querySelectorAll(".invoices-place-service-group"));
  const rows = await Promise.all(
    selections(state, body).map(async ({ selection, target }) => ({
      selection,
      target,
      columns: await previewColumns(selectedTerms(selection)),
    })),
  );

  return () => {
    state.paint = () => filterRows(state, rows, groups);
    state.paint();
  };
}
