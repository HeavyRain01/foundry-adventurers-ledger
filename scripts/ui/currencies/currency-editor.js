import { registerEditor, leavePanel } from "../workspace/editor-guard.js";
import {
  currencyIds,
  currencyVersions,
  configuredCurrencyDefinitions,
} from "../../infrastructure/foundry/currency-setting.js";
import { appendHistory } from "../blocks/revision-history/revision-history.js";
import { currencyForm } from "./currency-form.js";
import { definitionBaseline } from "../../domains/currencies/tenders/definitions-core.js";
import { rateEditor } from "./reporting-rate-editor.js";
import { displayRow, bindVisibility, restoreConfirmation } from "./currency-row.js";
import { observe, translate } from "../../infrastructure/foundry/client-messages.js";
import { renderDialogContent } from "../templates/dom.js";

import { visitCurrency, bindCurrencyNavigation } from "./currency-navigation.js";

function reset(state) {
  state.rows = configuredCurrencyDefinitions();

  const ids = currencyIds();

  state.ids = state.rows.map((row, index) => ids[index]);
  state.baseline = definitionBaseline(state.rows);
  state.removed = null;
  state.form = null;
}

function dirty(state) {
  return state.baseline !== definitionBaseline(state.rows);
}

function show(state, content, selector) {
  state.host.replaceChildren(content);
  if (selector) content.querySelector(selector)?.focus();
}

async function list(state, focus) {
  const current = state.controller.begin();

  state.form = null;

  const rows = await Promise.all(state.rows.map(displayRow));
  const removed =
    state.removed && translate("CurrencyRemoved", { name: state.removed.definition.label });
  const content = await renderDialogContent("currencies", { rows, removed, dirty: dirty(state) });

  if (!current()) return;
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
  const current = state.controller.begin();
  const existing = state.rows[index];
  const focus = existing ? editSelector(index) : actionSelector("add");
  const apply = async (definition) => {
    const rows = [...state.rows];

    rows[index] = definition;

    return persist(state, false, rows, editSelector(index));
  };
  const editor = await currencyForm(
    draft ?? existing,
    () => observe(leavePanel(state.host)),
    apply,
  );

  if (existing)
    await appendHistory(editor.content, currencyVersions()[state.ids[index]], async (fields) => {
      if (await leavePanel(state.host)) await form(state, index, fields);
    });
  if (!current()) return;
  state.form = editor;
  show(state, editor.content, '[name="label"]');
  protect(state, focus, draft);
  visitCurrency(state, "form:" + index, (local) => form(local, index));
}

async function reporting(state) {
  const current = state.controller.begin();
  const editor = await rateEditor(
    () => list(state, actionSelector("reporting")),
    state.controller.saveRates,
  );

  if (!current()) return;
  state.form = editor;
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
  const current = state.controller.begin();
  const content = await restoreConfirmation(dirty(state));

  if (current()) show(state, content, actionSelector("cancel"));
}

async function persist(state, restore, rows = state.rows, focus) {
  const alert = state.host.querySelector("[data-currency-error],[data-currency-validation]");

  try {
    const response = restore
      ? await state.controller.restore()
      : await state.controller.save(rows, state.ids, state.baseline);

    if (!response) return;
    if (response.error) {
      alert.textContent = translate(response.error);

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

export function currencyWorkspace(controller, saved) {
  const state = { saved, controller };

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
    close: controller.close,
  };
}
