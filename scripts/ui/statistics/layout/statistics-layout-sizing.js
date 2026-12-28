import { translate } from "../../dialogs.js";
import { bindWorkspaceSizing } from "../../workspace-sizing.js";
import { DIVIDER_WIDTH, paneWidths } from "../../workspace-widths-core.js";
const MINIMUM = 360;
export function bindReportSplit(row, pair, editing) {
  const available = () => Math.round(row.getBoundingClientRect().width) - DIVIDER_WIDTH;
  function commit(values) {
    const total = values[0] + values[1];
    pair.forEach((panel, index) => {
      panel.weight = values[index] / total;
    });
    sizing.size(values);
  }
  const sizing = editing ? bindWorkspaceSizing(row, commit, MINIMUM) : null;
  function refresh() {
    if (available() < MINIMUM * 2) {
      sizing?.cancel();
      row.style.removeProperty("grid-template-columns");
      return;
    }
    const weights = pair.map((panel) => panel.weight);
    const values = paneWidths(weights, available(), MINIMUM);
    if (sizing) sizing.size(values);
    else row.style.gridTemplateColumns = values.map((width) => width + "px").join(" 16px ");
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
