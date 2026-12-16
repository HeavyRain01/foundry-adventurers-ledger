import {
  appendQuoteHeading,
  openQuoteFolders,
  quoteLevel,
  eligibleQuote,
} from "./quote-folders.js";
import {
  closeDialogOnEscape,
  preserveNativeNavigation,
  preventSearchSubmit,
} from "../input/native-controls.js";
import { translate } from "./dialogs.js";

const fields = {
  serviceId: ["CatalogService", "ServiceSearch", "ChooseService", "icons/svg/wingfoot.svg"],
  attachmentId: ["CatalogPlace", "PlaceSearch", "StatsNoPlace", "icons/svg/castle.svg"],
  variantId: ["CatalogVariant", "QuoteVariantSearch", "QuoteBaseService", "icons/svg/book.svg"],
};
const PAGE_SIZE = 48;
const browsers = new WeakMap();

export function refreshQuoteFolders() {
  for (const dialog of document.querySelectorAll("[data-quote-browser][open]")) {
    const state = browsers.get(dialog);
    if (!state?.kind) continue;
    const { folderId } = state;
    openQuoteFolders(state);
    if (state.index?.tree.get(folderId)?.count) state.folderId = folderId;
    const focused = dialog.contains(document.activeElement);
    drawPage(state);
    if (focused && !dialog.contains(document.activeElement)) state.search.focus();
  }
}

function choices(select) {
  const options = Array.from(select.options).filter(
    (option) => !option.disabled && (option.value || select.name !== "serviceId"),
  );
  const names = new Set();
  const duplicates = new Set();
  for (const {
    dataset: { name },
  } of options) {
    if (names.has(name)) duplicates.add(name);
    names.add(name);
  }
  return options.map((option) => ({
    id: option.value,
    recordId: option.dataset.placeId ?? option.value,
    name: duplicates.has(option.dataset.name) ? option.label.trim() : option.dataset.name,
    image: option.dataset.image,
    context: option.dataset.context,
  }));
}

function paint(button, key, entry, action) {
  const [kind, , empty, fallback] = fields[key];
  const direct = key === "attachmentId" && entry?.id === "";
  const image = button.querySelector("img");
  image.hidden = direct || (key === "variantId" && entry?.id !== undefined);
  if (!direct) image.src = entry?.image || fallback;
  button.querySelector("[data-choice-kind]").textContent =
    (entry?.id !== undefined && entry.context) || translate(direct ? "QuoteDirect" : kind);
  button.querySelector("[data-choice-name]").textContent = entry?.name || translate(empty);
  button.querySelector("[data-choice-action]").textContent = translate(action);
}

function showScope(state) {
  const { dialog, search, folderId, index } = state;
  const folder = index && folderId !== index.rootId && index.tree.get(folderId)?.name;
  const label = folder
    ? translate("QuoteSearchFolder", { folder })
    : translate(fields[state.active][1]);
  search.placeholder = label;
  search.setAttribute("aria-label", label);
  dialog.querySelector("[data-quote-message]").textContent = folder
    ? translate("QuoteFolderEmpty", { folder })
    : translate("QuoteNoMatches");
  const recovery = dialog.querySelector("[data-quote-recovery]");
  recovery.hidden = !folder;
  recovery.textContent = folder ? translate("QuoteFolderRecovery") : "";
}

function drawPage(state, append = false) {
  const { results, search, active, form, template, dialog } = state;
  if (!append) results.replaceChildren();
  const query = search.value.trim().toLocaleLowerCase();
  const entries = state.entries.filter(
    (row) =>
      (!row.id && active === "attachmentId") ||
      (row.name || translate(fields[active][2])).toLocaleLowerCase().includes(query),
  );
  const redraw = () => drawPage(state);
  const matches = quoteLevel(state, append, redraw, query, entries);
  if (!append) showScope(state);
  const start = results.querySelectorAll("[data-quote-result]").length;
  for (const row of matches.slice(start, start + PAGE_SIZE)) {
    if (row.location) appendQuoteHeading(state, row.location, redraw);
    const button = template.cloneNode(true);
    const selected =
      form.elements[active].selectedIndex >= 0 && row.id === form.elements[active].value;
    paint(button, active, row, selected ? "QuoteChosen" : "QuoteChoose");
    button.dataset.quoteResult = row.id;
    button.setAttribute("aria-pressed", String(selected));
    results.append(button);
  }
  dialog.querySelector("[data-quote-more]").hidden = start + PAGE_SIZE >= matches.length;
  dialog.querySelector("[data-quote-clear]").hidden = !query;
  dialog.querySelector("[data-quote-empty]").hidden =
    matches.some((row) => row.id || !query) || (!query && !!results.childElementCount);
  if (append) results.querySelectorAll("[data-quote-result]")[start]?.focus();
}

function openBrowser(state, key) {
  state.active = key;
  state.dialog.querySelector("[data-variant-recovery]").hidden =
    key !== "variantId" || !state.form.elements.variantId.dataset.unavailable;
  state.entries = choices(state.form.elements[key]);
  const label = translate(fields[key][1]);
  state.dialog.setAttribute("aria-label", label);
  state.search.value = "";
  openQuoteFolders(state);
  drawPage(state);
  const pane = state.dialog.closest("[data-manager-panel]");
  if (pane) state.dialog.style.maxWidth = pane.offsetWidth + "px";
  state.dialog.showModal();
  state.search.focus();
}

function bindBrowser(state) {
  const { dialog, form, search } = state;
  closeDialogOnEscape(dialog);
  preserveNativeNavigation(dialog);
  preventSearchSubmit(search);
  search.addEventListener("change", (event) => event.stopPropagation());
  search.addEventListener("input", (event) => {
    event.stopPropagation();
    drawPage(state);
  });
  dialog.querySelector("[data-quote-close]").onclick = () => dialog.close();
  dialog.querySelector("[data-quote-clear]").onclick = () => {
    search.value = "";
    drawPage(state);
    search.focus();
  };
  dialog.querySelector("[data-quote-more]").onclick = () => drawPage(state, true);
  dialog.onclose = () => state.triggers.get(state.active)?.focus();
  state.results.onclick = (event) => {
    const button = event.target.closest("[data-quote-result]");
    if (!button) return;
    const select = form.elements[state.active];
    if (!eligibleQuote(state, button.dataset.quoteResult)) return dialog.close();
    if (select.selectedIndex < 0 || select.value !== button.dataset.quoteResult) {
      select.value = button.dataset.quoteResult;
      select.dispatchEvent(new Event("change", { bubbles: true }));
    }
    dialog.close();
  };
}

function syncTriggers(state) {
  for (const [key, button] of state.triggers) {
    const select = state.form.elements[key];
    const option = select.selectedOptions[0];
    const choice = select.dataset.unavailable
      ? { name: translate("Unavailable") }
      : option?.dataset;
    paint(button, key, choice, select.value ? "QuoteChange" : "QuoteChoose");
    button.hidden = key !== "serviceId" && !state.form.elements.serviceId.value;
    button.disabled =
      key !== "serviceId" &&
      !select.dataset.unavailable &&
      !Array.from(select.options).some((choice) => choice.value && !choice.disabled);
  }
}

export function bindQuotePicker(form) {
  const root = form.querySelector("[data-quote-picker]");
  const state = {
    form,
    triggers: new Map(),
    dialog: root.querySelector("dialog"),
    template: root.querySelector("template").content.firstElementChild,
    search: root.querySelector("[data-quote-search]"),
    results: root.querySelector("[data-quote-results]"),
  };
  for (const key of Object.keys(fields)) {
    const button = state.template.cloneNode(true);
    button.dataset.quoteField = key;
    button.setAttribute("aria-haspopup", "dialog");
    button.onclick = () => openBrowser(state, key);
    root.querySelector("[data-quote-triggers]").append(button);
    state.triggers.set(key, button);
    form.elements[key].addEventListener("change", () => syncTriggers(state));
  }
  browsers.set(state.dialog, state);
  bindBrowser(state);
  syncTriggers(state);
}
