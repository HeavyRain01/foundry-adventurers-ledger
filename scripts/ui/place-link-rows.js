import { serviceVariations } from "../catalog/catalog-records-core.js";
import { dialog, translate } from "./dialogs.js";
import { overrideSummary } from "./service-presentation.js";

export function placeLinkRows(draft, entries) {
  return draft.map(({ attachment, overrides }) => {
    const serviceId = attachment.serviceId;
    const service = entries.find((entry) => entry.id === serviceId);
    const parent = {
      serviceId,
      name: service?.name ?? attachment.name,
      summary: overrideSummary(attachment),
      image: attachment.image || service?.image || "icons/svg/book.svg",
      artwork: attachment.image || service?.image,
      removable: true,
    };
    const children = serviceVariations(entries, serviceId).map((variant) => {
      const local = overrides.find(({ variantId }) => variantId === variant.id);
      return {
        serviceId,
        variantId: variant.id,
        image: local?.image || variant.image || parent.image,
        artwork: local?.image || variant.image || parent.artwork,
        name: variant.name,
        summary: overrideSummary(local ?? {}),
        removable: Boolean(local),
      };
    });
    return { ...parent, variations: children };
  });
}

export function confirmUnlink(name, button, remove) {
  return dialog(
    "place-unlink",
    translate("PlaceUnlinkTitle"),
    { name },
    [
      { action: "cancel", label: translate("Cancel"), default: true },
      {
        action: "delete",
        label: translate("ServiceDelete"),
        class: "invoices-service-delete",
        callback: remove,
      },
    ],
    { close: () => button.isConnected && button.focus() },
  );
}

export function updateLinkOverride(state, row, next, variant) {
  if (!variant) row.attachment = next;
  else {
    row.overrides = row.overrides.filter(({ variantId }) => variantId !== variant.id);
    if (next.image || Object.keys(next.terms).length) row.overrides.push(next);
  }
  state.dirty = true;
}
