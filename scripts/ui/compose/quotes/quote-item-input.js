import { itemSource } from "../../../infrastructure/foundry/catalog/item-inputs.js";
import { resolveItemTerms } from "../../../domains/catalog/services/item-inputs-core.js";
import { bindTermDrop } from "../../blocks/term-editor/term-drop.js";
import { observe, translate } from "../../../infrastructure/foundry/client-messages.js";

const active = "[data-service-inputs]:enabled [data-item-value]";
const selections = new WeakMap();
const itemControl = (slot) => slot.querySelector("[data-item-target]");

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
      itemControl(slot).focus();

      return false;
    }
  }

  return true;
}

function feedback(slot, key) {
  const error = slot.querySelector("[data-item-error]");
  const target = itemControl(slot);
  const empty = !slot.querySelector("[data-item-value]").value;

  if (empty) target.textContent = translate(key ?? "ItemInputMissing");
  error.hidden = !key || empty;
  error.textContent = key ? translate(key) : "";
  target.setAttribute("aria-invalid", String(!!key));
}

export function checkQuoteItems(form, errors, quiet = false) {
  for (const field of form.querySelectorAll(active)) {
    if (selections.get(field)?.uuid === field.value) continue;

    const slot = field.closest("[data-item-slot]");
    const key = field.dataset.unavailable ? "ItemInputUnavailable" : "ItemInputMissing";

    if (!quiet) feedback(slot, key);
    errors.push({
      message: field.name.slice(6) + " — " + translate(key),
      fields: [itemControl(slot)],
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

  const link = slot.querySelector("[data-item-link]");

  link.hidden = !source;
  link.dataset.historyLink = source?.uuid ?? "";
  link.querySelector("span").textContent = source?.name ?? "";

  const image = link.querySelector("img");

  image.hidden = !source?.icon;
  if (source?.icon) image.src = source.icon;
  if (source) itemControl(slot).textContent = source.name;
  slot.querySelector("[data-item-clear]").hidden = !source;
  feedback(slot);
  field.dispatchEvent(new Event("input", { bubbles: true }));
}

function activeSlot(slot, field, restore) {
  if (field.matches(":disabled")) return false;

  return restore || (slot.isConnected && !slot.closest("[data-step-inactive], [hidden], [inert]"));
}

function bindSlot(slot, form) {
  const field = slot.querySelector("[data-item-value]");
  let revision = 0;

  async function choose(uuid, restore = false) {
    const attempt = ++revision;
    const source = await itemSource(uuid);

    if (attempt !== revision || !activeSlot(slot, field, restore)) return;
    if (source) return source;
    if (restore || !field.value) field.dataset.unavailable = "true";
    feedback(slot, "ItemInputUnavailable");
  }

  async function select(uuid, restore) {
    const item = await choose(uuid, restore);

    if (item) show(slot, item);
  }

  bindTermDrop(slot.querySelector("[data-item-input-drop]"), {
    resolve: choose,
    add: (source) => show(slot, source),
  });
  slot.querySelector("[data-item-clear]").addEventListener("click", () => {
    revision++;
    show(slot, null);
    itemControl(slot).focus();
  });
  form.elements.serviceId.addEventListener("change", () => revision++);
  if (field.value) observe(select(field.value, true));
}

export function bindQuoteItems(form) {
  for (const slot of form.querySelectorAll("[data-item-slot]")) bindSlot(slot, form);
}
