import { IMPORT_RESULT } from "../../../domains/catalog/starter/review-core.js";
import { GENERIC_PROFILE } from "../../../domains/catalog/starter/preset-core.js";
import { MODULE_ID } from "../../../core/identity.js";
import { observe, reportError } from "../../../infrastructure/foundry/client-messages.js";
import { renderDialogContent } from "../../templates/dom.js";
import { initialPage, local, resetDraft, starterContext, STARTER_PAGE } from "./starter-context.js";
import { navigateWorkspace } from "../../workspace/workspace-layout.js";

const DESTINATION = Object.freeze({ CATALOG: "catalog", CURRENCIES: "currencies" });
const drafts = new WeakMap();
let active;

function close(model) {
  model.dialog.close();
  model.dialog.remove();
  active = null;
  if (model.trigger?.isConnected) model.trigger.focus();
  else model.root.querySelector("[data-starter-open],button:not([disabled])")?.focus();
}

async function show(model, page, focus) {
  const revision = ++model.revision;

  model.page = page;

  const html = await renderDialogContent("starter-catalog", starterContext(model));

  if (revision !== model.revision || active !== model) return;
  if (!model.dialog) mount(model, html.firstElementChild);
  else model.dialog.replaceChildren(...html.firstElementChild.children);

  const dialog = model.dialog;

  if (!dialog.open) dialog.showModal();

  const selector = focus ?? (page === STARTER_PAGE.FIRST ? '[data-step="later"]' : "main");

  dialog.querySelector(selector)?.focus();
}

function progress(model, done, total) {
  const meter = model.dialog.querySelector("progress");

  if (!meter) return;
  meter.max = total;
  meter.value = done;
  model.dialog.querySelector("[data-count]").textContent = local("importingStatus", {
    done,
    total,
  });
}

async function start(model) {
  const { api } = model;

  if (!model.dialog.querySelector("form").reportValidity()) return;
  model.alert = "";
  await show(model, STARTER_PAGE.IMPORTING);

  let page;

  try {
    page = await api.run(model, (...counts) => progress(model, ...counts), local("Title"));
  } catch (error) {
    console.error(MODULE_ID, error);
    page = api.state() ? IMPORT_RESULT.RETRY : IMPORT_RESULT.CHANGED;
  }
  model.saved = api.state();
  if (page === IMPORT_RESULT.CHANGED) {
    model.entries = api.entries();
    model.options = api.options(model.preset);

    const language = model.draft.language;

    model.draft = null;
    resetDraft(model, language);
    model.alert = local("Changed");
    page = STARTER_PAGE.REVIEW;
  }
  if (model.saved) model.refresh();
  await show(model, page);
}

async function action(model, step) {
  if (model.page === STARTER_PAGE.IMPORTING || model.pending) return;
  if (step === "import") return start(model);
  if (step === "back") return show(model, STARTER_PAGE.REVIEW, model.returnFocus);
  if ([STARTER_PAGE.REVIEW, STARTER_PAGE.CONTENTS, STARTER_PAGE.CATEGORIES].includes(step)) {
    model.returnFocus = '[data-step="' + step + '"]';

    return show(model, step);
  }
  if (step === "never") {
    model.pending = true;
    try {
      await model.api.dismiss();
    } finally {
      model.pending = false;
    }
  }
  if (step === DESTINATION.CURRENCIES) drafts.set(model.api, model.draft);
  close(model);
  if (Object.values(DESTINATION).includes(step)) {
    const panel = await navigateWorkspace(
      model.root,
      step,
      undefined,
      (key) => !model.root.querySelector('[data-pane-key="' + key + '"] [data-draft]'),
    );

    if (!panel) ui.notifications.warn(local("Draft"));
  }
}

function change(model, target) {
  const { draft } = model;

  if (target.dataset.map) {
    draft.mapping[target.dataset.map] = target.value;

    return show(model, STARTER_PAGE.CATEGORIES, '[data-map="' + target.dataset.map + '"]');
  }
  if (!target.matches("select")) return;
  if (target.name === "language") resetDraft(model, target.value);
  else draft[target.name] = target.value;

  return show(model, STARTER_PAGE.REVIEW, '[name="' + target.name + '"]');
}

function listen(model) {
  const dialog = model.dialog;

  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    observe(action(model, "close"));
  });
  dialog.addEventListener("submit", (event) => event.preventDefault());
  dialog.addEventListener("click", (event) => {
    const step = event.target.closest("[data-step]")?.dataset.step;

    if (step) observe(action(model, step));
  });
  dialog.addEventListener("change", (event) => observe(change(model, event.target)));
  dialog.addEventListener("input", (event) => {
    const key = event.target.dataset.rename;

    if (!key) return;
    model.draft.names[key] = event.target.value;

    const context = starterContext(model);

    for (const input of dialog.querySelectorAll("[data-rename]")) {
      const invalid = context.errors.some((row) => row.key === input.dataset.rename && row.invalid);

      input.setCustomValidity(invalid ? local("Invalid") : "");
      input.nextElementSibling.hidden = !invalid;
    }
    dialog.querySelector('[data-step="import"]').disabled = context.invalid;
  });
}

function mount(model, dialog) {
  model.dialog = dialog;
  dialog.id = MODULE_ID + "-starter";
  document.body.append(dialog);
  listen(model);
}

function prepare(model) {
  const { api, preset } = model;

  model.saved = api.state();
  model.entries = api.entries();
  model.options = api.options(preset);

  const language = game.i18n.lang.split("-")[0];

  resetDraft(model, preset.languages.includes(language) ? language : "en");

  const previous = drafts.get(api);

  if (previous?.profile && previous.profile !== model.options.system)
    previous.profile = GENERIC_PROFILE;
  if (previous && model.options.generic.length) {
    if (!model.options.generic.some((cash) => cash.id === previous.currency))
      previous.currency = model.options.generic[0].id;
  }
  model.draft = model.saved ?? previous ?? model.draft;
  drafts.delete(api);

  return model.saved;
}

async function open(api, root, refresh, trigger) {
  if (active || !game.user.isGM) return;

  const model = { api, root, refresh, trigger, revision: 0 };

  active = model;
  try {
    Object.assign(model, await api.load());

    const saved = prepare(model);

    if (!root.isConnected) {
      active = null;

      return;
    }

    await show(model, initialPage(saved, trigger));
  } catch (error) {
    model.dialog?.remove();
    active = null;
    reportError(error);
  }
}

export function bindStarter(application, catalog) {
  const api = catalog.starter;
  const bound = new WeakSet();
  const bind = () => {
    const root = application.element;

    if (bound.has(root)) return;
    bound.add(root);

    const refresh = () => {
      for (const pane of root.querySelectorAll("[data-manager-content]"))
        if (
          pane.querySelector(
            ".invoices-services-list,.invoices-categories-list,.invoices-places-list",
          )
        )
          observe(catalog.mount(pane));
    };

    root.addEventListener("click", (event) => {
      const trigger = event.target.closest("[data-starter-open]");

      if (trigger) observe(open(api, root, refresh, trigger));
    });
    if (api.invite()) observe(open(api, root, refresh));
  };

  application.addEventListener("render", bind);
}
