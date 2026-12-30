const deliveryButtons = new WeakMap();

export function placeComposerControls(host, body, toolbar, mode) {
  const modeHost = host.querySelector("[data-compose-mode]");

  modeHost.toggleAttribute("data-service-composer", mode === "service");
  modeHost.toggleAttribute("data-one-off-composer", mode === "custom");

  const hasForm = Boolean(body.querySelector("form"));
  const controls = host.querySelector("[data-recipient-controls]");

  controls.replaceChildren(...(hasForm ? [toolbar] : []));

  const actions = host.querySelector("[data-review-action]");

  if (!actions) return;

  const buttons = deliveryButtons.get(body) ?? [
    ...body.querySelectorAll(
      "[data-custom-preview], [data-catalog-preview], [data-direct-delivery]",
    ),
  ];

  deliveryButtons.set(body, buttons);
  actions.replaceChildren(...buttons);
}

export function placeRecipients(body, picker) {
  const slot = body.querySelector("[data-compose-recipients]");

  if (!slot || slot.contains(picker)) return;
  slot.replaceChildren(picker);

  const actor = picker.querySelector("[name=actorId]");

  if (actor.value || body.querySelector("[data-draft]"))
    actor.dispatchEvent(
      new CustomEvent("change", { bubbles: true, detail: { composerSync: true } }),
    );
}

export function reviewOpener(form) {
  return form
    .closest("[data-transaction]")
    .querySelector("[data-custom-preview], [data-catalog-preview]");
}
