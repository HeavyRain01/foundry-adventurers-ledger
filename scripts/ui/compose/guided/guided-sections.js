import { updateTermHeading } from "../quotes/quote-terms.js";
import { invoiceTerms } from "../composer.js";
import { syncItemInputs } from "./guided-item-inputs.js";
import { markExpressions } from "./guided-formulas.js";
import { reviewOpener } from "../composer-controls.js";
import { collectErrors } from "../composer-validation.js";
import { translate } from "../../../infrastructure/foundry/client-messages.js";
import { purposeFor, routeFor } from "./guided-core.js";

const sections = {
  quote:
    "[data-transaction-source], [data-quote-picker], .invoices-transaction-name, [data-category-picker]",
  recipients: "[data-quote-delivery], [data-recipient-controls], [data-compose-recipients]",
  inputs: ".invoices-quote-inputs",
  price: "[data-catalog-prices], [data-adjustment=price]",
  rewards: "[data-rewards], [data-adjustment=rewards]",
  presentation: "[data-quote-artwork], .invoices-quote-description-layout",
  delivery: "[data-alert-slot], [data-schedule-mode], [data-schedule-editor]",
};

export function fieldStep(target) {
  if (!target) return;
  if (target.name === "serviceId" || target.closest("[data-quote-picker]")) return "quote";
  for (const [step, selector] of Object.entries(sections))
    if (target.closest(selector)) return step;
}

export function termsIn(form) {
  const { selections, rewardSelections } = invoiceTerms(form);

  return { price: !!selections.length, rewards: !!rewardSelections.length };
}

export function draftRoute(state) {
  const { form, draft } = state;
  const terms = termsIn(form);
  const inputs = !!form.querySelector("[data-service-inputs]:enabled:not([hidden])");

  if (
    !draft.purpose ||
    (state.view === "full" &&
      draft.last &&
      (draft.last.price !== terms.price || draft.last.rewards !== terms.rewards))
  )
    draft.purpose = purposeFor(terms, draft.purpose);
  draft.last = terms;
  if (terms.price && terms.rewards) draft.purpose = "exchange";
  state.route = routeFor(draft.purpose, inputs);
  state.terms = terms;
  if (!state.route.includes(draft.step))
    draft.step = state.route.find((candidate) => ["price", "rewards"].includes(candidate));
}

function checkAdjustedTerms({ draft, form, route, terms }, errors, add) {
  if (errors.has("inputs")) return;
  for (const [index, side] of ["price", "rewards"].entries()) {
    const column = draft.columns?.[index];

    if (!column || !terms[side] || !route.includes(side) || errors.has(side)) continue;

    const field = form.querySelector('[data-adjustment="' + side + '"]');

    if (column.invalid) add(side, "Adjust.Pending", field);
    else if (!column.rows.length && column.labels.length) add(side, "Adjust.Omitted", field);
  }
}

function checkPresentation(form, step, add) {
  const table = form.querySelector(
    "[data-table-lookup], [data-custom-table-result]:not([hidden]) [data-quote-table]:not([data-draw-status=ready]), [data-service-inputs]:enabled [data-quote-table]:not([data-draw-status=ready])",
  );

  if (table)
    add(
      table.closest("[data-service-inputs]") && step !== "presentation" ? "inputs" : "presentation",
      table.dataset.drawStatus === "error" ? "CatalogTableUnavailable" : "QuoteDrawing",
      table,
    );

  const editing = form.querySelector("[data-description-editing]:not([hidden])");

  if (editing) add("presentation", "Guided.InProgress", editing);
}

export function stepErrors(state) {
  const { form, services, route, terms } = state;
  const errors = new Map();
  const add = (step, key, field) => errors.set(step, { message: translate(key), fields: [field] });
  const price = form.querySelector("[data-catalog-prices]");
  const rewards = form.querySelector("[data-rewards]");

  for (const issue of collectErrors(form, services, true)) {
    if (issue.fields.includes(price) && issue.fields.includes(rewards)) continue;

    const step = fieldStep(issue.fields[0]) ?? "quote";

    if (!errors.has(step)) errors.set(step, issue);
  }
  if (
    form.elements.serviceId &&
    (!form.elements.serviceId.value || form.elements.variantId.dataset.unavailable)
  )
    add("quote", "Guided.MissingService", form.querySelector("[data-quote-field]"));
  if (!terms.price && route.includes("price")) add("price", "Guided.NeedPrice", price);
  if (!terms.rewards && route.includes("rewards")) add("rewards", "Guided.NeedRewards", rewards);
  checkPresentation(form, state.draft.step, add);
  checkAdjustedTerms(state, errors, add);

  const loot = form.querySelector("[data-loot-invalid]");

  if (loot) add("rewards", "Shared.RandomLoot", loot);
  if (form.querySelector("[data-adjustment-blocked]") && !errors.size)
    add(terms.price ? "price" : "rewards", "Adjust.Empty", terms.price ? price : rewards);
  state.ready =
    !errors.size &&
    !reviewOpener(form)?.disabled &&
    !form.querySelector(".invoices-transaction-terms").inert;

  return errors;
}

function updateTitle(form, step) {
  const title = form?.elements.namedItem("title");

  if (title?.required) {
    if (step === "quote") title.placeholder = translate("Guided.ExampleName");
    else title.removeAttribute("placeholder");
  }
}

function showAdjustment(panel, step, route) {
  const side = panel.dataset.adjustment;

  panel.querySelector("[data-percent]").disabled = !!step && !route.includes(side);

  const reward = side === "rewards";
  const label = step
    ? translate(reward ? "Rewards" : "CatalogPrice")
    : translate(reward ? "Adjust.RewardAdjustment" : "Adjust.PriceAdjustment");
  const heading = panel.querySelector(".invoices-term-adjustment__header strong");

  if (heading.textContent !== label) {
    heading.textContent = label;
    panel.setAttribute("aria-label", label);
  }
}

export function showSections({ host, form, draft, view, route }) {
  const step = view === "guided" && form ? draft.step : null;

  if (step) host.dataset.guidedStep = step;
  else delete host.dataset.guidedStep;
  if (form?.elements.serviceId) syncItemInputs(form, !!step);
  if (form?.elements.serviceId) markExpressions(form, step);
  updateTitle(form, step);
  for (const label of form?.querySelectorAll("[data-term-heading]") ?? []) updateTermHeading(label);
  for (const [key, selector] of Object.entries(sections)) {
    for (const section of host.querySelectorAll(selector)) {
      const preview = step === "inputs" && section.matches(".invoices-quote-description-layout");

      section.toggleAttribute("data-step-inactive", !!step && step !== key && !preview);
    }
  }
  for (const panel of host.querySelectorAll("[data-quote-adjustments] [data-adjustment]"))
    showAdjustment(panel, step, route);

  const terms = step === "price" || step === "rewards";

  host.querySelector("[data-purpose]").hidden =
    !terms && !(step === "quote" && !form.elements.serviceId);
  host
    .querySelector(".invoices-quote-conversion")
    .toggleAttribute("data-step-inactive", !!step && !terms);
  host.querySelector("[data-guided-footer]").hidden = !step;
  host.querySelector("[data-compose-prompt]").hidden = !step;
  host.querySelector("[data-progress]").hidden = !step;
}

export function focusStep(state, field) {
  const { host } = state;
  const title = host.querySelector("[data-compose-prompt] h2");
  const controls =
    "input:not([type=hidden],:disabled),select:enabled,button:enabled,textarea:enabled,[data-item-target][tabindex]";
  const target = field?.matches(controls)
    ? field
    : [...(field?.querySelectorAll(controls) ?? [])].find(
        (control) => control.getClientRects().length,
      );
  const panel = host.closest("[data-manager-panel]");

  if (panel) panel.scrollTop = 0;
  if (target?.getClientRects().length) target.focus();
  else title.focus({ preventScroll: true });
}
