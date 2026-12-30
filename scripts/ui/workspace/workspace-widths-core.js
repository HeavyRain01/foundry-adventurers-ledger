export const PANE_MINIMUM = 240;

export const DIVIDER_WIDTH = 16;

export function paneWidths(weights, available, minimum = PANE_MINIMUM) {
  const widths = Array(weights.length).fill(minimum);
  const remaining = weights.map((weight, index) => ({ weight, index }));

  remaining.sort((first, second) => first.weight - second.weight);

  let weightTotal = weights.reduce((sum, weight) => sum + weight, 0);

  while (remaining[0]?.weight * available < minimum * weightTotal) {
    const { weight } = remaining.shift();

    weightTotal -= weight;
    available -= minimum;
  }

  let offset = 0;

  for (const { weight, index } of remaining) {
    const next = offset + (weight / weightTotal) * available;

    widths[index] = Math.round(next) - Math.round(offset);
    offset = next;
  }

  return widths;
}

export function resizePair(widths, index, requested, minimum = PANE_MINIMUM) {
  const resized = [...widths];
  const total = widths[index] + widths[index + 1];

  resized[index] = Math.min(total - minimum, Math.max(minimum, Math.round(requested)));
  resized[index + 1] = total - resized[index];

  return resized;
}

export function widthWeights(previous, widths) {
  const visibleWeight = previous.slice(0, widths.length).reduce((sum, weight) => sum + weight, 0);
  const total = widths.reduce((sum, width) => sum + width, 0);

  return [
    ...widths.map((width) => (width / total) * visibleWeight),
    ...previous.slice(widths.length),
  ];
}

export function matchingWidths(first, second) {
  const firstTotal = first.reduce((sum, width) => sum + width, 0);
  const secondTotal = second.reduce((sum, width) => sum + width, 0);

  return first.every(
    (width, index) => Math.abs(width / firstTotal - second[index] / secondTotal) < 1e-9,
  );
}

export function focusedLayout(layout, focus, columns) {
  const start = Math.max(0, focus - columns + 1);
  const indices = [...layout.panes.keys()];
  const visible = indices.slice(start, start + columns);
  const order = [...visible, ...indices.filter((index) => !visible.includes(index))];

  return {
    ...layout,
    columns,
    panes: order.map((index) => layout.panes[index]),
    widths: order.map((index) => layout.widths[index]),
  };
}

export function withoutPane(layout, index) {
  if (layout.columns < 2 || index < 0 || index >= layout.columns) return layout;

  const order = [...layout.panes.keys()];

  order.splice(index, 1);
  order.splice(layout.columns - 1, 0, index);

  return {
    ...layout,
    columns: layout.columns - 1,
    panes: order.map((slot) => layout.panes[slot]),
    widths: order.map((slot) => layout.widths[slot]),
  };
}
