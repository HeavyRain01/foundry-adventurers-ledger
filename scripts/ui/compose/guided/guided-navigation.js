import { progressFor, destination } from "./guided-progress-core.js";
import { chosenPairs } from "../../shared/shared-composer.js";
import { reviewOpener } from "../composer-controls.js";
import { observe, translate } from "../../../infrastructure/foundry/client-messages.js";
import { fieldStep, focusStep, showSections, stepErrors, draftRoute } from "./guided-sections.js";
import { showSummary } from "./guided-summary.js";
import { showInputSummary } from "./guided-inputs.js";

function showProgress({ host, route, draft, errors }, step) {
  draft.progress = progressFor(draft.progress, route, step, errors);

  const index = route.indexOf(step);
  const progress = host.querySelector("[data-progress]");

  progress.querySelector("[data-step-title]").textContent = translate("Guided." + step);

  const position = translate("Guided.Position", { number: index + 1, total: route.length });
  const count = progress.querySelector("[data-step-position]");

  if (count.textContent !== position) count.textContent = position;
  for (const button of progress.querySelectorAll("[data-step]")) {
    const positionIndex = route.indexOf(button.dataset.step);

    button.hidden = positionIndex < 0;

    const candidate = button.dataset.step;

    button.disabled = positionIndex === index || !draft.progress.reached.has(candidate);

    const needsVisit = draft.progress.attention.has(candidate);

    button.toggleAttribute("data-attention", needsVisit);

    const label = translate("Guided." + candidate);

    button.title = needsVisit ? translate("Guided.NeedsVisit", { step: label }) : label;
    button.setAttribute("aria-label", button.title);
    if (positionIndex === index) button.setAttribute("aria-current", "step");
    else button.removeAttribute("aria-current");
    button.querySelector("span").textContent = String(positionIndex + 1);
  }
}

function scheduleHint({ host, form, errors }) {
  if (errors.has("delivery") || !host.querySelector("[data-schedule-mode] [value=repeat]:checked"))
    return;

  const count = host.querySelector("[data-installments]").valueAsNumber;
  const recipients = chosenPairs(form).length;

  if (!count || recipients < 2) return;

  return translate("Guided.ScheduleCount", { recipients, count, total: recipients * count });
}

function promptHint(prompt, service, exchange, shared) {
  if (service) {
    if (prompt === "quote") return "ServiceHint";
    if (prompt === "price" && exchange) return "ExchangeHint";
    if (prompt === "rewards" && shared) return "SharedHint";
  } else {
    if (prompt === "price") return exchange ? "ExchangePriceHint" : "ChargeHint";
    if (prompt === "rewards" && shared) return "PartyRewardsHint";
    if (prompt === "rewards") return exchange ? "ExchangeRewardsHint" : "RewardHint";
  }

  return prompt + "Hint";
}

function showPrompt(state) {
  const { host, form, draft } = state;
  const { step, purpose } = draft;
  const box = host.querySelector("[data-compose-prompt]");
  const shared = host.dataset.sharedMode;
  const prompt = step === "recipients" && shared ? "sharedRecipients" : step;
  const hint = promptHint(prompt, form.elements.serviceId, purpose === "exchange", shared);

  box.querySelector("h2").textContent = translate("Guided." + prompt + "Title");

  const summary = step === "delivery" && scheduleHint(state);

  box.querySelector("p").textContent = summary || translate("Guided." + hint);
  host.querySelector('[data-purpose] [value="' + purpose + '"]').checked = true;
}

function guidance(form, step, problem) {
  if (
    step === "quote" &&
    (problem?.fields[0]?.name === "title" ||
      (form.elements.serviceId && !form.elements.serviceId.value))
  )
    return "";

  return problem?.message ?? "";
}

function navigation({ host, route, draft, errors, ready, form, terms }) {
  const { step } = draft;
  const next = host.querySelector("[data-guide-next]");
  const last = step === "delivery";
  const problem = errors.get(step);
  const feedback = host.querySelector("[data-guidance]");
  const message = guidance(form, step, problem);

  if (feedback.textContent !== message) feedback.textContent = message;
  feedback.hidden = !message;
  host.querySelector("[data-guide-back]").hidden = route[0] === step;
  host.querySelector("[data-guide-review]").hidden =
    !ready || last || !!draft.progress.required.size;
  next.disabled =
    !!problem ||
    (last && !ready) ||
    (step === "quote" && form.querySelector(".invoices-transaction-terms").inert);

  const opening = step === "quote";
  const hasDetails =
    !opening ||
    terms.price ||
    terms.rewards ||
    form.elements.serviceId?.value ||
    chosenPairs(form).length;

  host.querySelector("[data-draft-summary]").hidden = !hasDetails;

  const label = opening ? "Guided.ToRecipients" : last ? "Guided.review" : "Guided.Next";

  next.querySelector("span").textContent = translate(label);
}

export function refreshGuided(state) {
  const { form, view, host, draft } = state;
  const reviewing = host.querySelector("[data-compose-mode]").hidden;

  if (form) draftRoute(state);
  showSections(state);
  if (!form || view !== "guided") return;
  if (!reviewing) state.errors = stepErrors(state);
  showProgress(state, reviewing ? "review" : draft.step);
  if (reviewing) {
    const hint = scheduleHint(state);

    if (hint) host.querySelector(".invoices-review-page__header h2").textContent = hint;

    return;
  }
  showPrompt(state);
  navigation(state);
  observe(showInputSummary(state));
  observe(showSummary(state));
}

function navigateTo(state, step, field) {
  if (!state.form || state.view !== "guided" || !state.route.includes(step)) return;

  const review = state.host.querySelector(".invoices-review-page");

  if (review?.inert) return;
  review?.querySelector("[data-draft-back]")?.click();
  if (state.draft.step !== step) state.draft.field = null;
  state.draft.step = step;
  state.refresh();
  focusStep(state, field);
}

function advance(state, review) {
  state.refresh();

  const { form, draft, route, errors } = state;
  const step = draft.step;

  if (!review && step !== "delivery" && !errors.has(step))
    return state.go(route[route.indexOf(step) + 1]);

  const invalid = route.find(
    (candidate) => errors.has(candidate) || draft.progress.required.has(candidate),
  );

  if (invalid) return state.go(invalid, errors.get(invalid)?.fields[0]);
  if (state.ready) reviewOpener(form).click();
}

function syncReview(state) {
  const { host } = state;

  state.refresh();
  if (state.view !== "guided" || host.querySelector("[data-compose-mode]").hidden) return;

  const invalid = state.route.find((step) => state.errors.has(step));

  if (invalid) {
    const field = state.errors.get(invalid).fields[0];

    queueMicrotask(() => state.go(invalid, field));
  }
}

function jump(state, target) {
  const { host } = state;
  const button = target.closest("[data-step]");

  if (!button || button.disabled) return;
  state.refresh();

  const { draft, errors } = state;
  const active = host.querySelector("[data-compose-mode]").hidden ? "review" : draft.step;
  const step = destination(draft.progress, errors, active, button.dataset.step);

  if (step === "review") advance(state, true);
  else state.go(step, errors.get(step)?.fields[0]);
}

export function bindNavigation(state) {
  const { host } = state;

  state.refresh = () => refreshGuided(state);
  state.go = (step, field) => navigateTo(state, step, field);
  host.querySelector("[data-guide-back]").onclick = () =>
    state.go(state.route[state.route.indexOf(state.draft.step) - 1]);
  host.querySelector("[data-guide-next]").onclick = () => advance(state, false);
  host.querySelector("[data-guide-review]").onclick = () => advance(state, true);
  host.querySelector("[data-progress]").onclick = ({ target }) => jump(state, target);
  host.addEventListener("invoicesReviewChanged", () => syncReview(state));
  host.addEventListener(
    "invoicesErrors",
    (event) => {
      if (state.view !== "guided") return;

      const { fields, message } = event.detail[0];
      const step = fieldStep(fields[0]) ?? state.draft.step;

      event.preventDefault();
      state.go(step, fields[0]);

      const feedback = host.querySelector("[data-guidance]");

      feedback.textContent = message;
      feedback.hidden = false;
    },
    true,
  );
}
