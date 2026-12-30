import { defaultLayout, startWorkspace } from "./saved-layout-core.js";
import { storedWorkspace, workspaceWriter } from "./workspace-storage.js";

export const playerDestinations = [
  { id: "pending", label: "INVOICES.PendingNavigation", icon: "fa-square-plus", pending: true },
  { id: "history", label: "INVOICES.MyHistory", icon: "fa-clock-rotate-left" },
  { id: "statistics", label: "INVOICES.MyStatistics", icon: "fa-chart-column" },
];

const flag = "playerWorkspaceLayouts";

export const playerLayoutWriter = () => workspaceWriter(flag);

export function playerWorkspace(start) {
  const defaults = defaultLayout(true);
  const state = startWorkspace(storedWorkspace(defaults.panes, defaults, flag), true);

  if (start === "pending") state.layout = entryLayout(state.layout);

  return state;
}

export function entryLayout(layout) {
  const panes = [...layout.panes];
  const index = panes.indexOf("pending");

  if (index > 0) panes[index] = panes[0];
  panes[0] = "pending";

  return { ...layout, columns: 1, panes };
}
