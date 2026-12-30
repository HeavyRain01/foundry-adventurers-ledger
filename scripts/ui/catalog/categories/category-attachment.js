import { attach, bindServiceDrop, relationOptions } from "../catalog-relations.js";
import { confirmCatalogAttachment } from "./category-confirmation.js";
import { observe, translate } from "../../../infrastructure/foundry/client-messages.js";

function confirmAttachment(card, target, category, state) {
  const focus = card.querySelector("h3 button");

  return confirmCatalogAttachment(focus, target, category, () =>
    attach(state.catalog, target, category.id, async () => {
      await state.list(target.id);
      state.changed();
    }),
  );
}

export function bindAttachmentCards(body, state, entries, places = false) {
  const records = new Map(entries.map((entry) => [entry.id, entry]));

  for (const card of body.querySelectorAll(places ? "[data-place-card]" : "[data-service-card]")) {
    const hint = card.querySelector("[data-category-drop-status]");
    const target = records.get(card.dataset.placeCard ?? card.dataset.serviceCard);
    const available = new Set(
      relationOptions(target, entries).options.map(({ id: sourceId }) => sourceId),
    );

    bindServiceDrop(card, {
      service: (categoryId) => {
        const source = records.get(categoryId);

        if (available.has(categoryId) && !card.hidden) return source;
      },
      preview: (category) => {
        hint.hidden = false;
        hint.textContent = translate(places ? "PlaceCardDrop" : "CategoryDrop", {
          name: category.name,
        });
        card.classList.add("invoices-valid-drop");
      },
      clear: () => {
        hint.hidden = true;
        card.classList.remove("invoices-valid-drop");
      },
      link: (category) => observe(confirmAttachment(card, target, category, state)),
    });
  }
}
