import { placeVariationRoute } from "../catalog/place-detail-core.js";
import { serviceVariations } from "../catalog/catalog-records-core.js";
import { transactionSelection } from "./catalog-cards.js";
import { observe, translate } from "./dialogs.js";
import { overrideSummary } from "./service-presentation.js";

export function placeServiceGroups(attachments, entries) {
  return attachments.flatMap((attachment) => {
    const service = entries.find((entry) => entry.id === attachment.serviceId);
    if (!service) return [];
    const canStart = Boolean(transactionSelection(attachment, entries));
    const artwork = attachment.image || service.image;
    const image = artwork || "icons/svg/book.svg";
    const variations = localVariations(entries, attachment, artwork, canStart);
    const count = variations.filter((row) => row.overridden).length;

    return [
      {
        id: attachment.id,
        name: service.name,
        image,
        canStart,
        artwork,
        summary: variations.length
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
  return serviceVariations(entries, attachment.serviceId).map((variant) => {
    const local = entries.find(
      (row) => row.attachmentId === attachment.id && row.variantId === variant.id,
    );
    const image = local?.image || variant.image || artwork;
    return {
      id: variant.id,
      attachmentId: attachment.id,
      overridden: Boolean(local && !local.inheritedOnly),
      detailId: local?.id ?? placeVariationRoute(attachment.id, variant.id),
      name: variant.name,
      artwork: image,
      image: image || "icons/svg/book.svg",
      canStart,
      summary: overrideSummary(local ?? {}),
    };
  });
}

export function bindPlaceVariations(body, state, entries) {
  for (const toggle of body.querySelectorAll("[data-place-disclosure]")) {
    const panel = toggle
      .closest(".invoices-place-service-group")
      .querySelector("[data-place-variations]");
    panel.id = "place-variations-" + foundry.utils.randomID();
    const summary = toggle.querySelector("small");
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
