import { registerEditor, leavePanel } from "./editor-guard.js";
import {
  currencyIds,
  currencyVersions,
  configuredCurrencyDefinitions,
  resetCurrencies,
  saveCurrencies,
} from "../invoices/currency-setting.js";
import { appendHistory } from "./revision-history.js";
import { currencyFields, currencyForm } from "./currency-form.js";
import { rateEditor } from "./reporting-rate-editor.js";
import { displayRow, bindVisibility } from "./currency-row.js";
import { observe, translate } from "./dialogs.js";
import { renderDialogContent } from "./templates/dom.js";

import { visitCurrency, bindCurrencyNavigation } from "./currency-navigation.js";

function reset(state) {
  state.rows = configuredCurrencyDefinitions();
  state.ids = state.rows.map((row, index) => currencyIds()[index]);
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
  bindVisibility(content, state, list);
  show(state, content, focus);
  visitCurrency(state, "list", list);
  if (dirty(state))
    registerEditor(content, {
      changed: () => true,
      subject: () => translate("ManagerCurrencies"),
      save: () => persist(state, false),
      discard: () => resetList(state),
    });
}

const actionSelector = (action) => '[data-currency="' + action + '"]';
const editSelector = (index) => '[data-currency-row="' + index + '"] ' + actionSelector("edit");

async function form(state, index, draft) {
  const existing = state.rows[index];
  const focus = existing ? editSelector(index) : actionSelector("add");
  const apply = async (definition) => {
    const rows = [...state.rows];
    rows[index] = definition;
    return persist(state, false, rows, editSelector(index));
  };
  state.form = await currencyForm(draft ?? existing, () => observe(leavePanel(state.host)), apply);
  if (existing)
    await appendHistory(
      state.form.content,
      currencyVersions()[state.ids[index]],
      async (fields) => {
        if (await leavePanel(state.host)) await form(state, index, fields);
      },
    );
  show(state, state.form.content, '[name="label"]');
  protect(state, focus, draft);
  visitCurrency(state, "form:" + index, (local) => form(local, index));
}

async function reporting(state) {
  state.form = await rateEditor(() => list(state, actionSelector("reporting")));
  show(state, state.form.content, '[name="display"]');
  protect(state, actionSelector("reporting"));
  visitCurrency(state, "reporting", reporting);
}

async function resetList(state) {
  reset(state);
  await list(state);
}
function protect(state, focus, draft) {
  const { content, changed, save } = state.form;
  registerEditor(content, {
    changed: () => Boolean(draft) || changed(),
    save,
    subject: () =>
      [
        translate("ManagerCurrencies"),
        content.querySelector('[name="label"]')?.value || content.querySelector("h2")?.textContent,
      ]
        .filter(Boolean)
        .join(" / "),
    discard: () => list(state, focus),
  });
}

async function confirmation(state) {
  const labels = ["CurrencyRestoreTitle", "CurrencyRestoreHelp", "Cancel", "RestoreDefaults"];
  const [title, message, cancelLabel, confirmLabel] = labels.map((key) => translate(key));
  const content = await renderDialogContent("currencies", {
    confirm: true,
    title,
    message,
    cancelLabel,
    confirmLabel,
    warnDraft: dirty(state),
  });

  show(state, content, actionSelector("cancel"));
}

async function persist(state, restore, rows = state.rows, focus) {
  const alert = state.host.querySelector("[data-currency-error],[data-currency-validation]");
  try {
    if (
      !restore &&
      state.baseline !== JSON.stringify(configuredCurrencyDefinitions().map(currencyFields))
    ) {
      alert.textContent = translate("CurrencySettingsChanged");
      return;
    }
    const error = restore ? await resetCurrencies() : await saveCurrencies(rows, state.ids);
    if (error) {
      alert.textContent = translate(error);
      return;
    }
    reset(state);
    await list(state, focus ?? actionSelector(restore ? "restore" : "add"));
    await state.saved();
    return true;
  } catch {
    alert.textContent = translate("CurrencySaveFailed");
    const button =
      state.host.querySelector(actionSelector(restore ? "confirm" : "save")) ??
      state.host.querySelector('[type="submit"]');
    button.textContent = translate("CurrencyRetry");
    button.focus();
  }
}

function changeList(state, action, index) {
  if (action === "delete") {
    const [definition] = state.rows.splice(index, 1);
    state.removed = { definition, index, key: state.ids.splice(index, 1)[0] };
    return list(state, actionSelector("undo"));
  }
  const removed = state.removed;
  state.rows.splice(removed.index, 0, removed.definition);
  state.ids.splice(removed.index, 0, removed.key);
  state.removed = null;
  return list(state, editSelector(removed.index));
}

async function act(state, button) {
  const action = button.dataset.currency;
  const index = Number(button.closest("[data-currency-row]")?.dataset.currencyRow);
  if (dirty(state) && ["reporting", "edit", "add"].includes(action)) {
    const currencyId = state.ids[index];
    if (!(await leavePanel(state.host))) return;
    if (action === "edit") return form(state, currencyId ? state.ids.indexOf(currencyId) : index);
  }
  if (action === "reporting") return reporting(state);
  if (action === "add" || action === "edit")
    return form(state, action === "add" ? state.rows.length : index);
  if (action === "delete" || action === "undo") return changeList(state, action, index);
  if (action === "restore") return confirmation(state);
  if (action === "save") return persist(state, false);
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
  if (state.busy || state.form || dirty(state) || !state.host?.querySelector(actionSelector("add")))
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
      if (!fresh && !state.form && !dirty(state)) return refresh(state);
      if (fresh) await list(state, actionSelector("add"));
    },
    refresh: () => refresh(state),
  };
}
