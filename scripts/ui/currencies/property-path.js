import { dateFieldCommand } from "../../input/native-controls.js";
import {
  currencyPropertyPaths,
  pathLookupId,
  pathLocale,
} from "../../infrastructure/foundry/foundry-currency-paths.js";

function closeLookup(lookup) {
  lookup.menu.hidden = true;
  lookup.input.removeAttribute("aria-activedescendant");
  if (lookup.input.hasAttribute("role")) lookup.input.setAttribute("aria-expanded", "false");
}

function openLookup(lookup) {
  if (!lookup.input.hasAttribute("role")) return;

  const query = lookup.input.value.trim().toLocaleLowerCase(pathLocale());
  const options = lookup
    .paths()
    .filter(({ path, label }) =>
      [path, label].some((part) => part.toLocaleLowerCase(pathLocale()).includes(query)),
    );
  const rows = options.map(({ path, label }, index) => {
    const row = lookup.prototype.cloneNode(true);

    row.id = lookup.list.id + "-" + index;
    row.dataset.path = path;
    row.textContent = label ? path + " · " + label : path;
    row.setAttribute("aria-selected", "false");

    return row;
  });

  lookup.list.replaceChildren(...rows);
  lookup.menu.querySelector("small").hidden = Boolean(rows.length);
  lookup.input.removeAttribute("aria-activedescendant");
  lookup.menu.hidden = false;
  lookup.input.setAttribute("aria-expanded", "true");
}

function choosePath(lookup, option) {
  lookup.input.value = option.dataset.path;
  lookup.input.dispatchEvent(new Event("input", { bubbles: true }));
  closeLookup(lookup);
}

function navigate(event, lookup) {
  if (!lookup.input.hasAttribute("role") || event.isComposing) return;

  const command = dateFieldCommand(event);

  if (lookup.menu.hidden && ["next", "previous"].includes(command)) openLookup(lookup);
  if (lookup.menu.hidden) return;

  const selected = lookup.list.querySelector('[aria-selected="true"]');

  if (command === "close") closeLookup(lookup);
  else if (command === "accept" && selected) choosePath(lookup, selected);
  else if (["next", "previous"].includes(command)) {
    const next =
      command === "next"
        ? (selected?.nextElementSibling ?? lookup.list.firstElementChild)
        : (selected?.previousElementSibling ?? lookup.list.lastElementChild);

    if (!next) return;
    selected?.setAttribute("aria-selected", "false");
    next.setAttribute("aria-selected", "true");
    lookup.input.setAttribute("aria-activedescendant", next.id);
    next.scrollIntoView({ block: "nearest" });
  } else return;
  event.preventDefault();
  event.stopPropagation();
}

function bindLookup(host, paths) {
  const input = host.querySelector("input");
  const list = host.querySelector('[role="listbox"]');

  list.id = pathLookupId();

  const lookup = {
    input,
    list,
    menu: list.parentElement,
    paths,
    prototype: host.querySelector("template").content.firstElementChild,
  };

  input.addEventListener("input", () =>
    input.value.trim() ? openLookup(lookup) : closeLookup(lookup),
  );
  input.addEventListener("keydown", (event) => navigate(event, lookup));
  input.addEventListener("blur", () => closeLookup(lookup));
  list.addEventListener("mousedown", (event) => event.preventDefault());
  list.addEventListener("click", (event) => {
    const option = event.target.closest('[role="option"]');

    if (option) choosePath(lookup, option);
  });

  return lookup;
}

function enableLookup(lookup, enabled) {
  closeLookup(lookup);
  if (enabled) {
    lookup.input.setAttribute("role", "combobox");
    lookup.input.setAttribute("aria-expanded", "false");
    lookup.input.setAttribute("aria-autocomplete", "list");
    lookup.input.setAttribute("aria-controls", lookup.list.id);
  } else
    for (const attribute of ["role", "aria-expanded", "aria-autocomplete", "aria-controls"])
      lookup.input.removeAttribute(attribute);
}

export function bindCurrencyPaths(form) {
  const cache = new Map();
  let sourceType;

  function paths(documentName, type) {
    const key = JSON.stringify([documentName, type]);

    if (!cache.has(key)) cache.set(key, currencyPropertyPaths(documentName, type));

    return cache.get(key);
  }

  const kind = form.elements.kind;
  const actor = bindLookup(form.querySelector("[data-currency-storage]"), () => paths("Actor"));
  const item = bindLookup(form.querySelector("[data-currency-quantity]"), () =>
    paths("Item", kind.value === "source" ? sourceType : undefined),
  );
  const update = () => {
    enableLookup(actor, kind.value === "actor");
    enableLookup(item, kind.value !== "actor");
  };

  kind.addEventListener("change", update);
  update();

  return (source) => {
    sourceType = source?.type;
    if (!item.menu.hidden) openLookup(item);
  };
}
