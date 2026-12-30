import { visitPane } from "../workspace/pane-history.js";

const editors = new WeakMap();

export function visitCurrency(state, view, restore) {
  visitPane(state.host, view, (panel) =>
    restore(editors.get(panel.querySelector("[data-currency-host]"))),
  );
}

export function bindCurrencyNavigation(host, state) {
  editors.set(host, state);
}
