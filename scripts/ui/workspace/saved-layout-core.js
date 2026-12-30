import { matchingWidths } from "./workspace-widths-core.js";

export function defaultLayout(player) {
  return {
    columns: player ? 1 : 2,
    panes: player ? ["pending", "history", "statistics"] : ["catalog", "compose", "statistics"],
    widths: [1, 1, 1],
    collapsed: !player,
  };
}

export function startWorkspace(state, player) {
  const preferred = state.saved.find((record) => record.name === state.startup);

  state.selected = preferred?.name ?? null;
  state.startup = state.selected;
  state.layout = structuredClone(preferred?.layout ?? defaultLayout(player));

  return state;
}

export function windowSettings(frame) {
  const sidebar = frame?.sidebar === true;
  const valid =
    frame?.fullScreen === false &&
    ["left", "top", "width", "height"].every((key) => Number.isFinite(frame[key])) &&
    frame.width > 0 &&
    frame.height > 0;

  if (!valid) return { fullScreen: true, sidebar };

  const { left, top, width, height } = frame;

  return { fullScreen: false, sidebar, left, top, width, height };
}

export function fittedBounds(frame, available, minimum) {
  if (frame.fullScreen) return { left: 0, top: 0, ...available };

  const width = Math.min(available.width, Math.max(minimum.width, frame.width));
  const height = Math.min(available.height, Math.max(minimum.height, frame.height));
  const left = Math.max(0, Math.min(frame.left, available.width - width));
  const top = Math.max(0, Math.min(frame.top, available.height - height));

  return { width, height, left, top };
}

export function matchesLayout(saved, current) {
  return (
    saved.columns === current.columns &&
    saved.collapsed === current.collapsed &&
    saved.panes.slice(0, saved.columns).every((key, index) => key === current.panes[index]) &&
    matchingWidths(
      saved.widths.slice(0, saved.columns),
      current.widths.slice(0, current.columns),
    ) &&
    JSON.stringify(windowSettings(saved.frame)) === JSON.stringify(windowSettings(current.frame))
  );
}

export function layoutNameError(records, name, reserved, except) {
  const key = name.trim().toLowerCase();

  if (!key) return "LayoutRequired";
  if ([reserved.toLowerCase(), "default"].includes(key)) return "LayoutReserved";
  if (records.some((record) => record.name !== except && record.name.toLowerCase() === key))
    return "LayoutDuplicate";
}

export function reviseLayouts(state, action, name, replacementData) {
  const next = structuredClone(state);
  const target = next.saved.find((record) => record.name === name);

  if (action === "startup") next.startup = target?.name ?? null;
  if (action === "save") {
    next.saved.push({ name, layout: replacementData });
    next.selected = name;
  }
  if (target && action === "update") target.layout = replacementData;
  if (target && (action === "rename" || action === "delete")) {
    const replacement = action === "rename" ? replacementData : null;

    if (next.startup === name) next.startup = replacement;
    if (next.selected === name) next.selected = replacement;
    if (replacement) target.name = replacement;
    else next.saved = next.saved.filter((record) => record !== target);
  }

  return next;
}
