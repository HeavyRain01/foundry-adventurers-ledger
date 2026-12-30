import { bindNavigation } from "./guided-navigation.js";
import { bindPurpose } from "./guided-purpose.js";
import { bindSummary } from "./guided-summary.js";
import { preserveDisclosureNavigation } from "../../../input/native-controls.js";
import { preferredView, rememberView } from "../compose-preference.js";
import { firstIncomplete, purposeFor, steps } from "./guided-core.js";
import { fieldStep, termsIn } from "./guided-sections.js";
import { translate } from "../../../infrastructure/foundry/client-messages.js";

export function guidedContext() {
  const view = preferredView();
  const options = (values) =>
    values.map((option) => ({
      value: option,
      label: translate("Guided." + option),
      selected: view === option,
    }));

  return {
    viewGroup: foundry.utils.randomID(),
    purposeGroup: foundry.utils.randomID(),
    views: options(["guided", "full"]),
    purposes: options(["charge", "reward", "exchange"]).map((option) => ({
      ...option,
      explanation: translate("Guided." + option.value + "Description"),
      [option.value]: true,
    })),
    steps: options(steps),
  };
}

function selectView(state, view) {
  const { host, draft, form } = state;
  const page = host.querySelector(".invoices-review-page");

  if (page?.inert) {
    host.querySelector('[data-compose-view][value="' + state.view + '"]').checked = true;

    return;
  }
  page?.querySelector("[data-draft-back]")?.click();
  state.view = view;
  rememberView(view);
  if (!form) return;
  state.refresh();
  if (view === "guided") {
    const field = fieldStep(draft.field);
    const step = state.route.includes(field)
      ? field
      : draft.visited
        ? draft.step
        : firstIncomplete(state.route, state.errors);

    draft.visited = true;
    state.go(step, field === step ? draft.field : null);
  } else if (draft.field?.getClientRects().length) draft.field.focus();
}

function watchFields(state) {
  const { host } = state;
  let queued = false;

  function refresh(event) {
    if (event?.target?.closest("[data-purpose], .invoices-compose-mode")) return;
    if (queued || !state.form) return;
    queued = true;
    queueMicrotask(() => {
      queued = false;
      if (state.form?.isConnected) state.refresh();
    });
  }

  // Read validity after the editor has applied its own input and change handlers.
  for (const name of ["input", "change"]) host.addEventListener(name, refresh);
  host.addEventListener("focusin", ({ target }) => {
    if (!host.querySelector("[data-compose-mode]").hidden && state.draft && fieldStep(target))
      state.draft.field = target;
  });

  const observer = new MutationObserver(refresh);
  const review = host.querySelector("[data-review-action]");

  observer.observe(review, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["disabled"],
  });
  host.querySelector(".invoices-compose-mode").onchange = ({ target }) =>
    selectView(state, target.value);
}

function bindDraft(state, form, previous) {
  // A pane refresh replaces the controls. Keep only the navigation state of that draft.
  const draft = {
    step: previous?.step ?? "quote",
    visited: previous?.visited ?? state.view === "guided",
    purpose: previous?.purpose,
    progress: previous?.progress,
  };
  const title = form.elements.namedItem("title");

  if (title?.required)
    title.addEventListener("blur", () => title.toggleAttribute("data-blurred", true));
  form.addEventListener("invoicesTermsReady", ({ detail }) => {
    if (!detail?.refresh || !draft.purpose) draft.purpose = purposeFor(termsIn(form));
    draft.last = undefined;
    if (state.form === form) showDraft(state);
  });
  form.addEventListener("invoicesAdjusted", ({ detail }) => {
    draft.columns = detail;
    if (state.form === form) state.refresh();
  });
  form.addEventListener("change", ({ target }) => {
    if (target.name === "serviceId") draft.columns = null;
  });

  return draft;
}

function showDraft(state) {
  state.refresh();

  const { draft, form, view } = state;

  if (
    !draft?.launch ||
    view !== "guided" ||
    form.querySelector(".invoices-transaction-terms").inert
  )
    return;
  draft.launch = false;
  state.go(firstIncomplete(state.route, state.errors));
}

export function bindGuided(host, services) {
  const drafts = new WeakMap();
  const view = host.querySelector("[data-compose-view]:checked").value;
  const state = { host, services, view, summaryRevision: 0 };

  bindNavigation(state);
  bindSummary(host);
  preserveDisclosureNavigation(host.querySelector("[data-formula-preview] summary"));
  bindPurpose(state);
  watchFields(state);

  return (form, launch, refreshedFrom) => {
    state.form = form;
    if (!form) return state.refresh();
    if (!drafts.has(form)) drafts.set(form, bindDraft(state, form, drafts.get(refreshedFrom)));
    state.draft = drafts.get(form);
    state.draft.launch = launch && state.view === "guided";
    showDraft(state);
  };
}
