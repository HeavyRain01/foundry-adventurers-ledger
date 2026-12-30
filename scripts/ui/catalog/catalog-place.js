import { placeVariationRoute } from "../../domains/catalog/places/place-detail-core.js";
import { linkedVariations } from "../../domains/catalog/places/place-variations-core.js";
import { transactionSelection } from "./catalog-cards.js";
import { observe, translate } from "../../infrastructure/foundry/client-messages.js";
import { overrideSummary, variationStatus } from "./services/service-presentation.js";

export function placeServiceGroups(attachments, entries) {
  return attachments.flatMap((attachment) => {
    const service = entries.find((entry) => entry.id === attachment.serviceId);

    if (!service) return [];

    const canStart = Boolean(transactionSelection(attachment, entries));
    const artwork = attachment.image || service.image;

    const variations = localVariations(entries, attachment, artwork, canStart);
    const customized =
      variations.length > 0 &&
      entries.some((row) => row.attachmentId === attachment.id && (row.local || row.excluded));
    const count = variations.filter((row) => row.overridden).length;

    return [
      {
        id: attachment.id,
        name: service.name,
        image: artwork || "icons/svg/book.svg",
        canStart,
        artwork,
        customized,
        summary:
          !customized && variations.length
            ? translate(count === 1 ? "PlaceVariationOverrideOne" : "PlaceVariationOverrideCount", {
                count,
              })
            : overrideSummary(attachment),
        variations,
      },
    ];
  });
}

function localVariations(entries, attachment, artwork, canStart) {
  const overrides = entries.filter((row) => row.attachmentId === attachment.id);

  return linkedVariations(entries, { attachment, overrides }).map((variant) => {
    const local = overrides.find((row) => row.variantId === variant.id);
    const image = local?.image || variant.image || artwork;

    return {
      id: variant.id,
      attachmentId: attachment.id,
      overridden: Boolean(local && !local.local && !local.inheritedOnly),
      detailId: local?.id ?? placeVariationRoute(attachment.id, variant.id),
      name: variant.name,
      artwork: image,
      image: image || "icons/svg/book.svg",
      excluded: local?.excluded,
      canStart: canStart && !local?.excluded,
      summary: variationStatus(variant, local),
    };
  });
}

export function bindPlaceVariations(body, state, entries) {
  for (const toggle of body.querySelectorAll("[data-place-disclosure]")) {
    const panel = toggle
      .closest(".invoices-place-service-group")
      .querySelector("[data-place-variations]");

    panel.id = "place-variations-" + foundry.utils.randomID();

    const summary = toggle.closest(".invoices-variation-summary").querySelector("small");

    summary.id = panel.id + "-summary";
    toggle.setAttribute("aria-describedby", summary.id);
    toggle.setAttribute("aria-controls", panel.id);
    toggle.addEventListener("click", () => {
      panel.hidden = !panel.hidden;
      toggle.setAttribute("aria-expanded", String(!panel.hidden));
    });
  }
  for (const button of body.querySelectorAll("[data-place-variation]")) {
    button.addEventListener("click", () => {
      const { attachmentId, placeVariation: variantId } = button.dataset;
      const attachment = entries.find(({ id: entryId }) => entryId === attachmentId);
      const selection = transactionSelection(attachment, entries);

      if (selection) observe(state.start({ ...selection, variantId }));
    });
  }
}

export function focusPlaceOverride(target, serviceId, variantId) {
  const selector =
    '[data-place-service-row="' +
    CSS.escape(serviceId) +
    '"]' +
    (variantId
      ? '[data-place-variant-row="' + CSS.escape(variantId) + '"]'
      : ":not([data-place-variant-row])");
  const row = target.querySelector(selector);

  if (row?.closest("[data-place-variations]")?.hidden)
    row.closest(".invoices-place-service-group").querySelector("[data-place-disclosure]").click();

  const edit = row?.querySelector("[data-place-link-edit]");

  if (edit) {
    edit.dataset.localDetail = "true";
    edit.click();
    delete edit.dataset.localDetail;
  }
}
