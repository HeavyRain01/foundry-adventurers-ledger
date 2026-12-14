import { updateFolderCount } from "./folder-view.js";
import { cardContext } from "./catalog-cards.js";
import { catalogLabel } from "./catalog-editor-context.js";
import { translate } from "./dialogs.js";

export function placesContext(entries) {
  const services = new Map(
    entries.filter(({ kind }) => kind === "service").map((entry) => [entry.id, entry]),
  );
  return entries
    .filter(({ kind }) => kind === "place")
    .map((entry) => {
      const card = cardContext(entry, entries);
      const links = card.children.map(({ serviceId }) => services.get(serviceId)).filter(Boolean);
      return {
        ...card,
        label: catalogLabel(entry),
        links,
        linkedCount: translate(links.length === 1 ? "PlaceLinkedOne" : "PlaceLinkedCount", {
          count: links.length,
        }),
        showStart: links.length > 0,
        disableStart: !links.some((service) => !service.archived),
      };
    });
}

export function bindPlaceSearch(body, rows, state) {
  const search = body.querySelector("[data-place-search]");
  if (!body.querySelector("[data-places-grid]") || !search) return;
  const apply = () => {
    const query = search.value.trim().toLocaleLowerCase();
    let count = 0;
    for (const [index, card] of body.querySelectorAll("[data-place-card]").entries()) {
      const { name, description } = rows[index];
      card.hidden = ![name, description].some((text) => text.toLocaleLowerCase().includes(query));
      count += Number(!card.hidden);
    }
    state.placeQuery = search.value;
    updateFolderCount(
      body,
      count,
      translate(count === 1 ? "PlaceCountOne" : "PlaceCount", { count }),
    );
  };
  search.value = state.placeQuery ?? "";
  search.addEventListener("input", apply);
  body.querySelector("[data-place-clear]")?.addEventListener("click", () => {
    search.value = "";
    apply();
    search.focus();
  });
  apply();
}
