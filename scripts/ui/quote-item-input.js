import { listboxCommand } from "../input/native-controls.js";
import { itemSource } from "../catalog/item-inputs.js";
import { resolveItemTerms } from "../catalog/item-inputs-core.js";
import { bindTermDrop } from "./term-drop.js";
import { observe, translate } from "./dialogs.js";

const active = "[data-service-inputs]:enabled [data-item-value]";
const selections = new WeakMap();

function showUsage(field, terms, name) {
  const usage = field.closest("[data-item-slot]").querySelector("[data-item-usage]");
  const description = field.form.querySelector("textarea[name=description]").value;
  const uses = [];
  if (description.includes("{{" + name + "}}")) uses.push(translate("Description"));
  const refers = (line) => line.itemInput === name;
  if (terms.price.some(refers)) uses.push(translate("CatalogPrice"));
  if (terms.rewards.some(refers)) uses.push(translate("Rewards"));
  usage.hidden = !field.value || !uses.length;
  if (!usage.hidden) {
    const labels = new Intl.ListFormat(game.i18n.lang).format(uses);
    usage.textContent = translate("ItemInputUsage", { labels });
  }
}

export function previewItemTerms(form, terms) {
  const items = new Map();
  for (const field of form.querySelectorAll(active)) {
    showUsage(field, terms, field.name.slice(6));
    const source = selections.get(field);
    if (source) items.set(field.name.slice(6), source);
  }
  for (const row of form.querySelectorAll(".invoices-transaction-terms [data-item-input]")) {
    const name = row.dataset.itemInput;
    row.querySelector("[data-reward-label],[data-item-label]").textContent =
      items.get(name)?.name ?? translate("ItemInputLabel", { name });
  }
  return resolveItemTerms(terms, items) ?? terms;
}

export async function recheckQuoteItems(form) {
  for (const field of form.querySelectorAll(active)) {
    const selected = selections.get(field);
    const latest = await itemSource(field.value);
    if (!form.isConnected || selections.get(field) !== selected || field.matches(":disabled"))
      return false;
    if (!latest || latest.name !== selected?.name) {
      const slot = field.closest("[data-item-slot]");
      show(slot, null);
      field.dataset.unavailable = "true";
      feedback(slot, "ItemInputUnavailable");
      slot.querySelector("[data-item-choose]").focus();
      return false;
    }
  }
  return true;
}

function feedback(slot, key) {
  const error = slot.querySelector("[data-item-error]");
  const target = slot.querySelector("[data-item-target]");
  const empty = !slot.querySelector("[data-item-value]").value;
  if (empty) target.textContent = translate(key || "CatalogDropItem");
  error.hidden = !key || empty;
  error.textContent = key ? translate(key) : "";
  slot.querySelector("[data-item-target]").setAttribute("aria-invalid", String(!!key));
}

export function checkQuoteItems(form, errors) {
  for (const field of form.querySelectorAll(active)) {
    if (selections.get(field)?.uuid === field.value) continue;
    const slot = field.closest("[data-item-slot]");
    const key = field.dataset.unavailable ? "ItemInputUnavailable" : "ItemInputMissing";
    feedback(slot, key);
    errors.push({
      message: field.name.slice(6) + " — " + translate(key),
      fields: [slot.querySelector("[data-item-choose]")],
    });
  }
}

function show(slot, source) {
  const field = slot.querySelector("[data-item-value]");
  selections.set(field, source);
  field.value = source?.uuid ?? "";
  field.dataset.itemName = source?.name ?? "";
  delete field.dataset.unavailable;
  slot.toggleAttribute("data-selected", !!source);
  slot.querySelector("[data-item-target]").textContent =
    source?.name ?? translate("CatalogDropItem");
  slot.querySelector("[data-item-clear]").hidden = !source;
  slot.querySelector("[data-item-choose]").textContent = translate(
    source ? "QuoteChange" : "ChooseItem",
  );
  feedback(slot);
  field.dispatchEvent(new Event("input", { bubbles: true }));
}

function availableItems() {
  const options = game.items.contents
    .filter((doc) => doc.visible)
    .map((doc) => new Option(doc.name, doc.uuid));
  for (const pack of game.packs) {
    if (pack.documentName !== "Item" || !pack.visible) continue;
    for (const row of pack.index)
      options.push(new Option(pack.title + " / " + row.name, pack.getUuid(row._id)));
  }
  return options;
}
function bindChoice(slot, choose) {
  const button = slot.querySelector("[data-item-choose]");
  const list = slot.querySelector("[data-item-list]");
  function toggle(open) {
    list.hidden = !open;
    button.setAttribute("aria-expanded", String(open));
    (open ? list : button).focus();
  }
  button.addEventListener("click", () => {
    const options = availableItems();
    list.replaceChildren(new Option(translate("CatalogSelect"), ""), ...options);
    toggle(list.hidden);
  });
  list.addEventListener("change", () => {
    if (list.value) observe(choose(list.value));
    toggle(false);
  });
  list.addEventListener("keydown", (event) => {
    if (listboxCommand(event) !== "close") return;
    event.preventDefault();
    event.stopPropagation();
    toggle(false);
  });
}

function bindSlot(slot, form) {
  const field = slot.querySelector("[data-item-value]");
  let revision = 0;
  async function choose(uuid, restore = false) {
    const attempt = ++revision;
    const source = await itemSource(uuid);
    if (attempt !== revision || (!restore && !form.isConnected) || field.matches(":disabled"))
      return;
    if (source) return source;
    if (restore || !field.value) field.dataset.unavailable = "true";
    feedback(slot, "ItemInputUnavailable");
  }
  async function select(uuid, restore) {
    const item = await choose(uuid, restore);
    if (item) show(slot, item);
  }
  bindChoice(slot, select);
  bindTermDrop(slot.querySelector("[data-item-target]"), {
    resolve: choose,
    add: (source) => show(slot, source),
  });
  slot.querySelector("[data-item-clear]").addEventListener("click", () => {
    revision++;
    show(slot, null);
    slot.querySelector("[data-item-choose]").focus();
  });
  form.elements.serviceId.addEventListener("change", () => revision++);
  if (field.value) observe(select(field.value, true));
}

export function bindQuoteItems(form) {
  for (const slot of form.querySelectorAll("[data-item-slot]")) bindSlot(slot, form);
}
