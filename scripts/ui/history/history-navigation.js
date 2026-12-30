import { registerCardPane } from "../workspace/card-navigation.js";
import { bindInvoiceList, showInvoiceList } from "../individual/invoice-list.js";

export function bindHistoryPane(state, render, backToGrid, openRecord) {
  const pane = state.target.closest("[data-manager-content]");

  if (!pane) return;
  if (state.pending)
    bindInvoiceList(state.scroller, () => {
      if (state.requested) return backToGrid(state);
    });
  registerCardPane(pane, {
    editing: () => false,
    list: () => (state.pending ? showInvoiceList(state.scroller) : render(state)),
    show: (invoiceId) =>
      state.pending
        ? openRecord(state, invoiceId)
        : render(state, invoiceId === "grid" ? null : invoiceId, state.origin),
  });
}
