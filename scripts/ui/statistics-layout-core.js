const panels = ["totals", "timeline", "breakdown", "share"];
export function defaultReportLayout() {
  return panels.map((panelId, index) => ({ id: panelId, half: index >= 2, weight: 1 }));
}
export function readReportLayout(saved) {
  if (
    !Array.isArray(saved) ||
    saved.length !== panels.length ||
    new Set(saved.map((panel) => panel?.id)).size !== panels.length ||
    !saved.every(
      (panel) =>
        panels.includes(panel?.id) &&
        typeof panel.half === "boolean" &&
        Number.isFinite(panel.weight) &&
        panel.weight > 0 &&
        panel.weight <= 1,
    )
  )
    return defaultReportLayout();
  return saved.map(({ id: panelId, half, weight }) => ({ id: panelId, half, weight }));
}
export function reportRows(layout) {
  const rows = [];
  for (const panel of layout) {
    const previous = rows.at(-1);
    if (panel.half && previous?.length === 1 && previous[0].half) previous.push(panel);
    else rows.push([panel]);
  }
  return rows;
}
export function moveReportPanel(layout, source, destination) {
  if (source < 0 || destination < 0 || source >= layout.length || destination >= layout.length)
    return;
  layout.splice(destination, 0, ...layout.splice(source, 1));
}

export function directionalLayout(layout, panelId, direction, stacked) {
  const rows = stacked ? layout.map((panel) => [panel]) : reportRows(layout);
  const source = layout.findIndex((panel) => panel.id === panelId);
  const panel = layout[source];
  const row = rows.findIndex((group) => group.includes(panel));
  if (row < 0) return null;
  const column = rows[row].indexOf(panel);
  const horizontal = direction === "left" || direction === "right";
  const step = direction === "up" || direction === "left" ? -1 : 1;
  const adjacent = horizontal ? rows[row] : rows[row + step];
  const neighbor = horizontal
    ? adjacent[column + step]
    : adjacent?.[Math.min(column, adjacent.length - 1)];
  if (!neighbor) return null;
  const nextLayout = [...layout];
  if (horizontal || stacked || neighbor.half === panel.half) {
    const next = layout.indexOf(neighbor);
    [nextLayout[source], nextLayout[next]] = [neighbor, panel];
  } else
    moveReportPanel(nextLayout, source, layout.indexOf(step < 0 ? adjacent[0] : adjacent.at(-1)));
  return nextLayout;
}
