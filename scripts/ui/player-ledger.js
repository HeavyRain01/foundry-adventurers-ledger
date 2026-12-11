import { storedWorkspace, workspaceWriter } from "./workspace-storage.js";

export const playerDestinations = [
  { id: "pending", label: "INVOICES.PendingNavigation", icon: "fa-square-plus", pending: true },
  { id: "history", label: "INVOICES.MyHistory", icon: "fa-clock-rotate-left" },
  { id: "statistics", label: "INVOICES.MyStatistics", icon: "fa-chart-column" },
];

const flag = "playerWorkspaceLayouts";
export const playerLayoutWriter = () => workspaceWriter(flag);

export function playerWorkspace() {
  const panes = ["history", "statistics", "pending"];
  return storedWorkspace(panes, { columns: 2, panes, widths: [1, 1, 1], collapsed: false }, flag);
}
