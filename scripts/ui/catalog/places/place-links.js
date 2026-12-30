import { bindPlaceAdjustments, preparePreviews } from "./place-adjustments.js";
import {
  linkedVariations,
  toggleAvailability,
} from "../../../domains/catalog/places/place-variations-core.js";
import { restoredDrafts } from "../../../infrastructure/persistence/catalog/catalog-versions.js";
import { categoryIds } from "../../../domains/catalog/categories/categories-core.js";
import { placeLinks } from "../../../domains/catalog/places/place-links-core.js";
import { prepareCategoryBrowser } from "../categories/category-picker.js";
import { bindPlaceVariations } from "../catalog-place.js";
import { catalogLabel } from "../catalog-editor-context.js";
import { bindServiceDrop } from "../catalog-relations.js";
import { observe, translate } from "../../../infrastructure/foundry/client-messages.js";
import { focusRow, confirmUnlink, placeLinkRows } from "./place-link-rows.js";
import { openPlaceOverride } from "./place-override-switch.js";
import { renderDialogContent } from "../../templates/dom.js";

function availableServices(entries, links) {
  const linked = new Set(links.map(({ attachment }) => attachment.serviceId));
  const services = entries.filter(
    (entry) => entry.kind === "service" && (!entry.archived || linked.has(entry.id)),
  );

  return services.map((service) => ({
    ...service,
    image: service.image || "icons/svg/book.svg",
    label: services.some((entry) => entry.id !== service.id && entry.name === service.name)
      ? catalogLabel(service)
      : service.name,
    category: categoryIds(service)
      .map((categoryId) => entries.find((entry) => entry.id === categoryId)?.name)
      .filter(Boolean)
      .join(translate("PriceSeparator")),
  }));
}

function bindSearch(body, linked, target) {
  const dialog = body.querySelector("dialog");
  const open = prepareCategoryBrowser(
    dialog,
    (choice) => !choice.hasAttribute("data-archived") || choice.disabled,
  );

  target.addEventListener("click", () => {
    for (const choice of dialog.querySelectorAll("[data-place-link-service]"))
      choice.disabled = linked(choice.dataset.placeLinkService);
    open(target);
  });
  dialog.addEventListener("close", () => target.focus());

  return dialog;
}

function bindLinks(form, body, state, services) {
  const find = (serviceId) =>
    services.find((service) => !service.archived && service.id === serviceId);
  const linked = (serviceId) =>
    state.rows.some(({ attachment }) => attachment.serviceId === serviceId);
  const status = body.querySelector("[data-place-link-status]");
  const dialog = bindSearch(body, linked, state.search);
  const message = (text = "") => {
    status.textContent = text;
    status.hidden = !text;
  };
  const duplicate = (name) => translate("PlaceDuplicateLink", { name });
  const link = (service) => {
    if (state.editing || !service) return;
    if (linked(service.id)) return message(duplicate(service.name));
    message();
    state.rows.push({
      attachment: { serviceId: service.id, name: service.name, terms: {} },
      overrides: [],
    });
    state.dirty = true;
    state.filters.querySelector("input[type=search]").value = "";
    if (dialog.open) dialog.close();
    state.search.focus();
    observe(drawRows(state));
  };

  for (const button of body.querySelectorAll("[data-place-link-service]"))
    button.addEventListener("click", () => link(find(button.dataset.placeLinkService)));
  bindPlaceDrop(form, state.search, { find, linked, message, duplicate, link });
}

function bindPlaceDrop(form, target, { find, linked, message, duplicate, link }) {
  bindServiceDrop(target, {
    service: (sourceId) => target.getAttribute("aria-disabled") !== "true" && find(sourceId),
    preview: (service) => {
      const isLinked = linked(service.id);

      target.classList.toggle("invoices-valid-drop", !isLinked);

      const name = form.elements.namedItem("name").value.trim() || translate("PlaceDropUnnamed");

      message(
        isLinked
          ? duplicate(service.name)
          : translate("PlaceDropServicePreview", {
              name: service.name,
              target: name,
            }),
      );
    },
    clear: () => {
      target.classList.remove("invoices-valid-drop");
      message();
    },
    link,
  });
}

function removeRow(state, row, variant, button) {
  const remove = () => {
    if (variant) row.overrides = row.overrides.filter(({ variantId }) => variantId !== variant.id);
    else state.rows = state.rows.filter((link) => link !== row);
    state.dirty = true;

    return drawRows(state, button);
  };

  if (!variant && !row.attachment.id && !row.overrides.length) return remove();

  return confirmUnlink(row, variant, button, remove);
}

function bindAdd(body, state) {
  for (const add of body.querySelectorAll("[data-add-place-variation]")) {
    const row = state.rows.find(
      (link) => link.attachment.serviceId === add.dataset.addPlaceVariation,
    );

    add.addEventListener("click", () =>
      observe(openPlaceOverride(state, row, undefined, add, "add")),
    );
  }
}

function bindRows(body, state) {
  bindAdd(body, state);
  for (const card of body.querySelectorAll("[data-place-service-row]")) {
    const { placeServiceRow, placeVariantRow } = card.dataset;
    const row = state.rows.find(({ attachment }) => attachment.serviceId === placeServiceRow);
    const variant =
      placeVariantRow &&
      linkedVariations(state.entries, row).find((entry) => entry.id === placeVariantRow);
    const edit = card.querySelector("[data-place-link-edit]");
    const remove = card.querySelector("[data-place-link-delete]");

    card.querySelector("[data-open-place-override]")?.addEventListener("click", () => edit.click());

    const copy = card.querySelector("[data-place-copy]");

    copy?.addEventListener("click", () =>
      observe(openPlaceOverride(state, row, variant, copy, "copy")),
    );

    const toggle = card.querySelector("[data-place-toggle]");

    toggle?.addEventListener("click", () => {
      if (state.editing || state.switching) return;
      toggleAvailability(row, variant);
      state.dirty = true;
      observe(drawRows(state, toggle));
    });
    edit?.addEventListener("click", () => observe(openPlaceOverride(state, row, variant, edit)));
    remove?.addEventListener("click", () => observe(removeRow(state, row, variant, remove)));
  }
}

async function drawRows(state, focus, localId) {
  const attempt = ++state.revision;

  const expanded = new Set(
    Array.from(
      state.host.querySelectorAll('[data-place-disclosure][aria-expanded="true"]'),
      (toggle) => toggle.closest("[data-place-service-row]").dataset.placeServiceRow,
    ),
  );
  const rows = placeLinkRows(state.rows, state.entries);
  const name =
    state.search.closest("form")?.elements.namedItem("name").value.trim() ||
    state.place.name ||
    translate("CatalogPlace");
  const body = await renderDialogContent("place-link-rows", { rows, name });
  const show = await preparePreviews(state, body);

  if (state.revision !== attempt) return;
  bindPlaceVariations(body);
  for (const toggle of body.querySelectorAll("[data-place-disclosure]"))
    if (expanded.has(toggle.closest("[data-place-service-row]").dataset.placeServiceRow))
      toggle.click();
  bindRows(body, state);
  state.host.replaceChildren(body);
  show();
  if (focus) focusRow(state, body, focus, localId);
}

export async function bindPlaceLinks(form, entry, entries, navigation) {
  const section = form.querySelector("[data-place-links]");

  if (!section) return () => undefined;

  const original = placeLinks(entries, entry.id);
  const services = availableServices(entries, original);
  const body = await renderDialogContent("place-links", { services });
  const state = {
    rows: structuredClone(restoredDrafts.has(entry) ? (entry.links ?? []) : original),
    dirty: restoredDrafts.has(entry),
    place: entry,
    navigation,
    host: body.querySelector("[data-place-linked-rows]"),
    entries,
    revision: 0,
  };

  state.search = body.querySelector("[data-place-service-drop]");
  bindLinks(form, body, state, services);
  bindPlaceAdjustments(state, form, body);
  await drawRows(state);
  section.replaceWith(...body.children);

  return () => {
    if (state.editing || state.switching) return { error: "PlaceFinishOverride" };

    return state.dirty && JSON.stringify(original) !== JSON.stringify(state.rows)
      ? { original, next: state.rows }
      : undefined;
  };
}
