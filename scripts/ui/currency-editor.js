import {
  configuredCurrencyDefinitions,
  resetCurrencies,
  saveCurrencies,
} from "../invoices/currency-setting.js";
import { currencyFields, currencyForm } from "./currency-form.js";
import { rateEditor } from "./reporting-rate-editor.js";
import { currencyIcon } from "./currency-icon.js";
import { observe, translate } from "./dialogs.js";
import { renderDialogContent } from "./templates/dom.js";

import { visitCurrency, bindCurrencyNavigation } from "./currency-navigation.js";

const kinds = {
  actor: "ActorField",
  source: "CurrencyItemStorage",
  pf2eCoin: "PF2eCoin",
  owned: "CurrencyOwned",
};
async function displayRow(definition) {
  const { kind, storage, label, icon, quantityPath } = currencyFields(definition);
  return {
    label,
    image: (await currencyIcon(kind, storage, icon)).path,
    summary: [
      translate(kinds[kind]),
      kind === "source" && quantityPath ? quantityPath : storage,
    ].join(" · "),
    edit: translate("CurrencyEditNamed", { name: label }),
    remove: translate("CurrencyDeleteNamed", { name: label }),
  };
}

function reset(state) {
  state.rows = configuredCurrencyDefinitions();
  state.baseline = JSON.stringify(state.rows.map(currencyFields));
  state.removed = null;
  state.form = null;
}

function dirty(state) {
  return state.baseline !== JSON.stringify(state.rows.map(currencyFields));
}

function show(state, content, selector) {
  state.host.replaceChildren(content);
  if (selector) content.querySelector(selector)?.focus();
}

async function list(state, focus) {
  state.form = null;
  const rows = await Promise.all(state.rows.map(displayRow));
  const removed =
    state.removed && translate("CurrencyRemoved", { name: state.removed.definition.label });
  const content = await renderDialogContent("currencies", { rows, removed, dirty: dirty(state) });
  show(state, content, focus);
  visitCurrency(state, "list", list);
}

const actionSelector = (action) => '[data-currency="' + action + '"]';
const editSelector = (index) => '[data-currency-row="' + index + '"] ' + actionSelector("edit");

async function form(state, index) {
  const existing = state.rows[index];
  const focus = existing ? editSelector(index) : actionSelector("add");
  const apply = (definition) => {
    state.rows[index] = definition;
    observe(list(state, editSelector(index)));
  };
  state.form = await currencyForm(existing, () => observe(list(state, focus)), apply);
  show(state, state.form.content, '[name="label"]');
  visitCurrency(state, "form:" + index, (local) => form(local, index));
}

async function reporting(state) {
  state.form = await rateEditor(() => observe(list(state, actionSelector("reporting"))));
  show(state, state.form.content, '[name="display"]');
  visitCurrency(state, "reporting", reporting);
}

async function confirmation(state, closing) {
  const labels = closing
    ? ["CurrencyCloseTitle", "CurrencyCloseHelp", "OverrideKeep", "CurrencyDiscardClose"]
    : ["CurrencyRestoreTitle", "CurrencyRestoreHelp", "Cancel", "RestoreDefaults"];
  const [title, message, cancelLabel, confirmLabel] = labels.map((key) => translate(key));
  const content = await renderDialogContent("currencies", {
    confirm: true,
    title,
    message,
    cancelLabel,
    confirmLabel,
    warnDraft: !closing && dirty(state),
  });
  if (closing) state.previous = state.host.firstElementChild;
  show(state, content, actionSelector("cancel"));
}

async function persist(state, restore) {
  const alert = state.host.querySelector("[data-currency-error]");
  try {
    if (
      !restore &&
      state.baseline !== JSON.stringify(configuredCurrencyDefinitions().map(currencyFields))
    ) {
      alert.textContent = translate("CurrencySettingsChanged");
      return;
    }
    const error = restore ? await resetCurrencies() : await saveCurrencies(state.rows);
    if (error) {
      alert.textContent = translate(error);
      return;
    }
    reset(state);
    await list(state, actionSelector(restore ? "restore" : "add"));
    await state.saved();
  } catch {
    alert.textContent = translate("CurrencySaveFailed");
    state.host.querySelector(actionSelector(restore ? "confirm" : "save")).textContent =
      translate("CurrencyRetry");
    state.host.querySelector(actionSelector(restore ? "confirm" : "save"))?.focus();
  }
}

function changeList(state, action, index) {
  if (action === "delete") {
    const [definition] = state.rows.splice(index, 1);
    state.removed = { definition, index };
    return list(state, actionSelector("undo"));
  }
  const removed = state.removed;
  state.rows.splice(removed.index, 0, removed.definition);
  state.removed = null;
  return list(state, editSelector(removed.index));
}

async function act(state, button) {
  const action = button.dataset.currency;
  const index = Number(button.closest("[data-currency-row]")?.dataset.currencyRow);
  if (action === "reporting") {
    return reporting(state);
  }
  if (action === "add" || action === "edit")
    return form(state, action === "add" ? state.rows.length : index);
  if (action === "delete" || action === "undo") return changeList(state, action, index);
  if (action === "restore") return confirmation(state, false);
  if (action === "save") return persist(state, false);
  if (state.closeDecision) {
    if (action === "cancel") {
      show(state, state.previous, state.form ? '[name="label"]' : actionSelector("save"));
    }
    state.closeDecision.resolve(action === "confirm");
    state.closeDecision = null;
    return;
  }
  if (action === "confirm") return persist(state, true);
  return list(state, actionSelector("restore"));
}

function bind(state, host) {
  state.host = host;
  bindCurrencyNavigation(host, state);
  state.host.onclick = (event) => {
    const button = event.target.closest("[data-currency]");
    if (!button || state.busy) return;
    state.busy = true;
    observe(
      act(state, button).finally(() => {
        state.busy = false;
      }),
    );
  };
  reset(state);
}

async function refresh(state) {
  if (
    !state.host?.querySelector('[data-currency="add"]') ||
    state.busy ||
    state.form ||
    dirty(state)
  )
    return;
  reset(state);
  await list(state);
}

export function currencyWorkspace(saved = () => {}) {
  const state = { saved };
  return {
    async mount(target) {
      const fresh = !state.host;
      if (fresh) bind(state, target.firstElementChild);
      if (state.host.parentElement === target && !fresh) return refresh(state);
      target.replaceChildren(state.host);
      const changed =
        !state.form &&
        !dirty(state) &&
        state.baseline !== JSON.stringify(configuredCurrencyDefinitions().map(currencyFields));
      if (changed) reset(state);
      if (fresh || changed) await list(state, actionSelector("add"));
    },
    refresh: () => refresh(state),
    async mayClose(navigate) {
      if (state.busy) return false;
      if (!state.host || !(dirty(state) || state.form?.changed())) return true;
      if (state.closeDecision) return false;
      navigate();
      const decision = Promise.withResolvers();
      state.closeDecision = decision;
      await confirmation(state, true);
      return decision.promise;
    },
  };
}
