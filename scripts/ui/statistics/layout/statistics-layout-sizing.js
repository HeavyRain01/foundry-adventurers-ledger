import { translate } from "../../../infrastructure/foundry/client-messages.js";
import { bindWorkspaceSizing } from "../../workspace/workspace-sizing.js";
import { DIVIDER_WIDTH, paneWidths } from "../../workspace/workspace-widths-core.js";

export const PANEL_MINIMUM = 360;

// Keep the stacked layout in statistics-layout.css below this width.
export const PANEL_PAIR_MINIMUM = PANEL_MINIMUM * 2 + DIVIDER_WIDTH;

export function panelColumns(widths) {
  return widths.map((width) => width + "px").join(" " + DIVIDER_WIDTH + "px ");
}

export function bindReportSplit(row, pair, editing) {
  const available = () => Math.round(row.getBoundingClientRect().width) - DIVIDER_WIDTH;

  function commit(values) {
    const total = values[0] + values[1];

    pair.forEach((panel, index) => {
      panel.weight = values[index] / total;
    });
    sizing.size(values);
  }

  const sizing = editing ? bindWorkspaceSizing(row, commit, PANEL_MINIMUM) : null;

  function refresh() {
    if (available() < PANEL_MINIMUM * 2) {
      sizing?.cancel();
      row.style.removeProperty("grid-template-columns");

      return;
    }

    const weights = pair.map((panel) => panel.weight);
    const values = paneWidths(weights, available(), PANEL_MINIMUM);

    if (sizing) sizing.size(values);
    else row.style.gridTemplateColumns = panelColumns(values);
  }

  refresh();

  const observer = new ResizeObserver(refresh);

  observer.observe(row);

  return () => {
    observer.disconnect();
    sizing?.destroy();
  };
}

export function labelReportDivider(row, first, second) {
  const divider = row.querySelector("[data-pane-divider]");

  divider.dataset.leading = first.querySelector("h3").textContent.trim();
  divider.setAttribute(
    "aria-label",
    translate("ResizePanes", {
      leading: divider.dataset.leading,
      trailing: second.querySelector("h3").textContent.trim(),
    }),
  );
  divider.setAttribute("aria-controls", first.id);
}

export function rememberReportWidth(target) {
  const draft = target.querySelector("[data-pane-sizing]:not([hidden]) [name=paneWidth]");

  if (!draft) return;

  const panel = draft.closest(".invoices-report-row").querySelector("[data-cell]").dataset.cell;
  const draftWidth = draft.value;
  const previous = target.ownerDocument.activeElement;

  return () => {
    const row = target
      .querySelector('[data-cell="' + panel + '"]')
      ?.closest(".invoices-report-row");
    const divider = row?.querySelector("[data-pane-divider]:not([hidden])");

    if (!divider) return;
    divider.click();
    row.querySelector("[name=paneWidth]").value = draftWidth;
    if (previous?.isConnected) previous.focus({ preventScroll: true });
  };
}
