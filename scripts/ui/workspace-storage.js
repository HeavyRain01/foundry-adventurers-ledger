import { MODULE_ID } from "../core/identity.js";
import { observe } from "./dialogs.js";

const FLAG = "workspaceLayouts";
const DEFAULT_PANES = ["compose", "catalog", "statistics"];
const DEFAULT_WIDTHS = [50, 50, 50];

function validLayout(layout, destinations) {
  return (
    layout &&
    [1, 2, 3].includes(layout.columns) &&
    Array.isArray(layout.panes) &&
    layout.panes.length === 3 &&
    new Set(layout.panes).size === 3 &&
    layout.panes.every((destination) => destinations.includes(destination)) &&
    Array.isArray(layout.widths) &&
    layout.widths.length === 3 &&
    layout.widths.every((width) => Number.isInteger(width) && width >= 25 && width <= 75)
  );
}

export function storedWorkspace(destinations) {
  const stored = game.user.getFlag(MODULE_ID, FLAG);
  const layout = validLayout(stored?.layout, destinations)
    ? stored.layout
    : { columns: 1, panes: DEFAULT_PANES, widths: DEFAULT_WIDTHS, collapsed: false };
  const saved = Array.isArray(stored?.saved)
    ? stored.saved.filter(
        (record) => typeof record?.name === "string" && validLayout(record.layout, destinations),
      )
    : [];
  const selected = saved.find((record) => record.name === stored?.selected)?.name ?? null;
  return structuredClone({ layout, saved, selected });
}

export function workspaceWriter() {
  let pending = Promise.resolve();
  return (state) => {
    const snapshot = JSON.stringify(state);
    pending = pending
      .catch(() => {})
      .then(() => game.user.setFlag(MODULE_ID, FLAG, JSON.parse(snapshot)));
    observe(pending);
  };
}
