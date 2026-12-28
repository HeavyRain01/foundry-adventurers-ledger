import { PANEL_DIRECTION } from "../../../input/navigation-core.js";

const PANEL_ORDER = Object.freeze(["totals", "timeline", "breakdown", "share"]);

export function defaultReportLayout() {
  return PANEL_ORDER.map((panelId, index) => ({ id: panelId, half: index >= 2, weight: 1 }));
}

export function readReportLayout(saved) {
  if (
    !Array.isArray(saved) ||
    saved.length !== PANEL_ORDER.length ||
    new Set(saved.map((panel) => panel?.id)).size !== PANEL_ORDER.length ||
    !saved.every(
      (panel) =>
        PANEL_ORDER.includes(panel?.id) &&
        typeof panel.half === "boolean" &&
        Number.isFinite(panel.weight) &&
        panel.weight > 0 &&
        panel.weight <= 1,
    )
  )
    return defaultReportLayout();

  return saved.map(({ id: panelId, half, weight, breakBefore }) => ({
    id: panelId,
    half,
    weight,
    ...(half && breakBefore === true && { breakBefore: true }),
  }));
}

export function reportRows(layout) {
  const rows = [];

  for (const panel of layout) {
    const previous = rows.at(-1);

    if (panel.half && !panel.breakBefore && previous?.length === 1 && previous[0].half)
      previous.push(panel);
    else rows.push([panel]);
  }

  return rows;
}

export function moveReportPanel(layout, source, destination) {
  if (source < 0 || destination < 0 || source >= layout.length || destination >= layout.length)
    return;

  const order = [...layout];

  order.splice(destination, 0, ...order.splice(source, 1));
  layout.splice(0, layout.length, ...preserveBreaks(layout, order));
}

// Breaks belong to slots, so swapping panels cannot pull two rows back together.
function preserveBreaks(layout, order) {
  return order.map(({ breakBefore: ignored, ...panel }, index) => {
    if (panel.half && layout[index].breakBefore) panel.breakBefore = true;

    return panel;
  });
}

function flattenRows(rows) {
  return rows.flatMap((row, index) =>
    row.map(({ id: panelId, half, weight }, column) => ({
      id: panelId,
      half,
      weight,
      ...(half &&
        !column &&
        rows[index - 1]?.length === 1 &&
        rows[index - 1][0].half && { breakBefore: true }),
    })),
  );
}

function changeRow(rows, row, panel, direction) {
  const current = rows[row],
    above = rows[row - 1];

  if (direction === PANEL_DIRECTION.DOWN && current.length === 2) {
    current.splice(current.indexOf(panel), 1);
    rows.splice(row + 1, 0, [panel]);

    return flattenRows(rows);
  }
  if (
    direction === PANEL_DIRECTION.UP &&
    current.length === 1 &&
    panel.half &&
    above?.length === 1 &&
    above[0].half
  ) {
    above.push(panel);
    rows.splice(row, 1);

    return flattenRows(rows);
  }
}

export function directionalLayout(layout, panelId, direction, stacked) {
  const rows = stacked ? layout.map((panel) => [panel]) : reportRows(layout);
  const source = layout.findIndex((panel) => panel.id === panelId);
  const panel = layout[source];
  const row = rows.findIndex((group) => group.includes(panel));

  if (row < 0) return null;

  const changed = !stacked && changeRow(rows, row, panel, direction);

  if (changed) return changed;

  const column = rows[row].indexOf(panel);
  const horizontal = direction === PANEL_DIRECTION.LEFT || direction === PANEL_DIRECTION.RIGHT;
  const step = direction === PANEL_DIRECTION.UP || direction === PANEL_DIRECTION.LEFT ? -1 : 1;
  const adjacent = horizontal ? rows[row] : rows[row + step];
  const neighbor = horizontal
    ? adjacent[column + step]
    : adjacent?.[Math.min(column, adjacent.length - 1)];

  if (!neighbor) return null;

  const nextLayout = [...layout];

  if (horizontal || stacked || neighbor.half === panel.half) {
    const next = layout.indexOf(neighbor);

    [nextLayout[source], nextLayout[next]] = [neighbor, panel];

    return preserveBreaks(layout, nextLayout);
  } else
    moveReportPanel(nextLayout, source, layout.indexOf(step < 0 ? adjacent[0] : adjacent.at(-1)));

  return nextLayout;
}
