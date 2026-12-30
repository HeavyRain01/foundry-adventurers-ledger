import { pageOf, pageInstances } from "./workspace-navigation-core.js";
import { MODULE_ID } from "../../core/identity.js";
import { defaultLayout } from "./saved-layout-core.js";

const FLAG = "workspaceLayouts";

function migratePlayerLayout({ active, widths, ...layout }, panes) {
  const weights = [...widths];

  if (layout.columns === 1 && active === panes[1]) {
    panes.reverse();
    weights.reverse();
  }

  return {
    ...layout,
    panes: [...panes, "pending"],
    widths: [...weights, (weights[0] + weights[1]) / 2],
  };
}

function replaceRetired(panes, retired, replacement) {
  const previous = pageInstances(retired);
  const available = pageInstances(replacement);

  for (const [index, key] of panes.entries()) {
    if (previous.includes(key))
      panes[index] = available.find((instance) => !panes.includes(instance));
  }
}

function migrateLayout(layout, destinations) {
  if (!Array.isArray(layout?.panes)) return layout;
  if (!layout.panes.every((key) => typeof key === "string")) return null;

  const panes = layout.panes.map((key) => (key === "catalog-secondary" ? "catalog~2" : key));

  if (
    destinations.includes("pending") &&
    panes.length === 2 &&
    Array.isArray(layout.widths) &&
    layout.widths.length === 2
  ) {
    return migratePlayerLayout(layout, panes);
  }
  if (destinations.includes("pending")) replaceRetired(panes, "invoice", "pending");
  if (destinations.includes("currencies")) replaceRetired(panes, "configuration", "currencies");
  if (!panes.includes("batches")) return { ...layout, panes };

  const replacement = ["history", ...destinations].find(
    (destination) => destinations.includes(destination) && !panes.includes(destination),
  );

  return {
    ...layout,
    panes: panes.map((destination) => (destination === "batches" ? replacement : destination)),
  };
}

function validLayout(layout, destinations, count) {
  return (
    layout &&
    Number.isInteger(layout.columns) &&
    layout.columns >= 1 &&
    layout.columns <= count &&
    Array.isArray(layout.panes) &&
    layout.panes.length === count &&
    new Set(layout.panes).size === count &&
    layout.panes.every(
      (key) =>
        typeof key === "string" &&
        destinations.includes(pageOf(key)) &&
        pageInstances(pageOf(key)).includes(key),
    ) &&
    Array.isArray(layout.widths) &&
    layout.widths.length === count &&
    layout.widths.every((width) => Number.isFinite(width) && width > 0 && width <= 1e6)
  );
}

export function storedWorkspace(destinations, defaults = defaultLayout(false), flag = FLAG) {
  const stored = game.user.getFlag(MODULE_ID, flag);
  const current = migrateLayout(stored?.layout, destinations);
  const valid = (layout) => validLayout(layout, destinations, defaults.panes.length);
  const layout = valid(current) ? current : defaults;
  const saved = Array.isArray(stored?.saved)
    ? stored.saved
        .map((record) => ({ ...record, layout: migrateLayout(record?.layout, destinations) }))
        .filter(
          (record) =>
            typeof record?.name === "string" && record.name.trim() && valid(record.layout),
        )
    : [];
  const selected = saved.find((record) => record.name === stored?.selected)?.name ?? null;
  const startup = saved.find((record) => record.name === stored?.startup)?.name ?? null;
  const state = structuredClone({ layout, saved, selected, startup });

  if (defaults.collapsed !== undefined) {
    state.layout.collapsed ??= defaults.collapsed;
    for (const record of state.saved) record.layout.collapsed ??= defaults.collapsed;
  }

  return state;
}

export function workspaceWriter(flag = FLAG) {
  let pending = Promise.resolve();

  return {
    save(state) {
      const snapshot = JSON.stringify(state);

      pending = pending
        .catch(() => {})
        .then(() => game.user.setFlag(MODULE_ID, flag, JSON.parse(snapshot)));

      return pending;
    },
    flush: () => pending.catch(() => {}),
  };
}
