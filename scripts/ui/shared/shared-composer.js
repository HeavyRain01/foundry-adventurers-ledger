import { translate } from "../../infrastructure/foundry/client-messages.js";
import { refreshRewardDrop } from "../blocks/term-editor/reward-lines.js";
import { reviewOpener } from "../compose/composer-controls.js";

export function chosenPairs(host) {
  return Array.from(
    host.querySelectorAll("[data-recipient-pair]:checked"),
    (input) => input.dataset,
  );
}

function actorCount(picker) {
  return new Set(chosenPairs(picker).map(({ actorId }) => actorId)).size;
}

export function servicePricing(form) {
  if (!form.closest("[data-shared-mode]")) return {};
  if (!form.querySelector("[data-price-per-actor]:enabled:checked")) return {};

  return { priceCount: Math.max(1, actorCount(form)) };
}

function updateOptions(host, picker, perActor) {
  const shared = host.hasAttribute("data-shared-mode");
  const direct = host.querySelector("[data-direct-delivery]");

  if (direct) direct.disabled = shared || !!reviewOpener(host)?.disabled;

  const repeat = host.querySelector('[data-schedule-mode] [value="repeat"]');

  repeat.disabled = shared || !!host.querySelector('[data-schedule-mode] [value="once"]').disabled;

  const pricing = host.querySelector("[data-service-pricing]");

  if (!pricing) return;
  pricing.hidden = !shared;

  const toggle = pricing.querySelector("[data-price-per-actor]");

  toggle.disabled = !shared;
  toggle.checked = perActor;

  const count = actorCount(picker);

  pricing.querySelector("output").textContent = translate(
    count === 1 ? "Shared.OneActor" : "Shared.Actors",
    { count },
  );
}

function synchronize(host) {
  const fields = host.querySelector(".invoices-transaction-terms");

  fields?.dispatchEvent(
    new CustomEvent("change", { bubbles: true, detail: { composerSync: true } }),
  );
}

function bindDelivery(host, refresh) {
  const buttons = host.querySelectorAll("[data-delivery]");

  for (const button of buttons)
    button.onclick = () => {
      if (button.getAttribute("aria-pressed") === "true") return;
      for (const choice of buttons) choice.setAttribute("aria-pressed", String(choice === button));
      if (button.dataset.delivery === "shared") {
        host.dataset.sharedMode = "shared";

        const repeat = host.querySelector('[data-schedule-mode] [value="repeat"]:checked');

        if (repeat) {
          repeat.checked = false;
          repeat.dispatchEvent(new Event("change", { bubbles: true }));
        }
      } else delete host.dataset.sharedMode;
      refresh();
    };
}

export function bindSharedComposer(host, picker) {
  if (!host.querySelector("[data-quote-delivery]")) return () => {};

  let perActor = false;

  function refresh() {
    if (!host.contains(picker)) return;
    updateOptions(host, picker, perActor);
    refreshRewardDrop(host);
    synchronize(host);
  }

  bindDelivery(host, refresh);
  host.addEventListener("change", ({ target }) => {
    if (target.matches("[data-price-per-actor]")) perActor = target.checked;
  });
  picker.addEventListener(
    "change",
    (event) => {
      if (event.target.matches("[data-recipient-pair]") && host.hasAttribute("data-shared-mode"))
        refresh();
    },
    true,
  );

  return refresh;
}
