import {
  safeDescription,
  textDescription,
} from "../../../infrastructure/foundry/description-html.js";
import { configureCategoryMenu, localizeDescriptionMenu } from "./category-description-menu.js";
import { configureInputSuggestions } from "../suggestions/input-suggestions.js";
import {
  descriptionLimit,
  escapeDescription,
  RICH_DESCRIPTION,
} from "../../../core/description.js";
import { LOCALE_PREFIX } from "../../../core/identity.js";

export function descriptionExcerpt(description = "", format) {
  const text = format === RICH_DESCRIPTION ? safeDescription(description).textContent : description;

  return text.replace(/@UUID\[[^\]]+\](?:\{([^}]+)\})?/g, (token, label) => label ?? "");
}

async function uuidLink(uuid, label, viewer) {
  const target = await foundry.utils.fromUuid(uuid).catch(() => null);

  if (
    !target?.visible ||
    !target.sheet ||
    (viewer !== game.user && !target.testUserPermission(viewer, "OBSERVER"))
  )
    return document.createTextNode(label ?? game.i18n.localize(LOCALE_PREFIX + ".Unavailable"));

  // Build an interactive link only after the native visibility check.
  const link = document.createElement("button");

  link.type = "button";
  link.className = "invoices-document-link";
  link.textContent = label || target.name;
  if (target.documentName === "Item") {
    link.classList.add("invoices-document-link--item");

    const image = new Image(20, 20);

    image.alt = "";
    image.src = target.img || "icons/svg/item-bag.svg";
    link.prepend(image);
  }
  link.addEventListener("click", () => {
    if (target.visible && (viewer === game.user || target.testUserPermission(viewer, "OBSERVER")))
      void target.sheet.render({ force: true });
  });

  return link;
}

async function documentLinks(root, viewer) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];

  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const node of nodes) {
    if (node.parentElement.closest("a, code, pre")) continue;

    const text = node.textContent;
    const matches = [...text.matchAll(/@UUID\[([^\]]+)\](?:\{([^}]+)\})?/g)];

    if (!matches.length) continue;

    const fragment = document.createDocumentFragment();
    let offset = 0;

    for (const [token, uuid, label] of matches) {
      const index = text.indexOf(token, offset);

      fragment.append(text.slice(offset, index), await uuidLink(uuid, label, viewer));
      offset = index + token.length;
    }
    fragment.append(text.slice(offset));
    node.replaceWith(fragment);
  }
}

const EDITOR_PLUGINS = "plugins";
const renderedDescriptions = new WeakSet();

export async function renderDescriptions(root, viewer = game.user) {
  for (const target of root.querySelectorAll("[data-description-format]:not(textarea,input)")) {
    if (renderedDescriptions.has(target)) continue;

    const rich = target.dataset.descriptionFormat === RICH_DESCRIPTION;

    if (!rich && !target.textContent.includes("@UUID[")) continue;

    const safe = rich ? safeDescription(target.textContent) : textDescription(target.textContent);

    await documentLinks(safe, viewer);
    target.replaceChildren(...safe.childNodes);
    renderedDescriptions.add(target);
  }
}

export function activateEditor(field, button, html) {
  if (field.hidden) return;

  const { HTMLProseMirrorElement } = foundry.applications.elements;
  // Serialize the reconstructed, allowlisted content for Foundry's editor.
  const initial = html ? safeDescription(field.value).innerHTML : escapeDescription(field.value);
  const editor = HTMLProseMirrorElement.create({ name: field.name, value: initial });

  field.disabled = field.hidden = true;
  if (button) button.hidden = true;
  editor.dataset.invoiceDescription = field.name;
  if (field.closest(".invoices-rich-description-field"))
    editor.addEventListener(EDITOR_PLUGINS, configureInputSuggestions);
  if (
    !field.closest("[data-quote-description]") &&
    field.closest(
      ".invoices-category-description-editor, .invoices-transaction-details, .invoices-reminder-message",
    )
  )
    editor.addEventListener(EDITOR_PLUGINS, configureCategoryMenu);
  else if (
    field.closest(".invoices-editor-dialog, [data-catalog-fields], .invoices-terms-override-editor")
  )
    editor.addEventListener(EDITOR_PLUGINS, localizeDescriptionMenu);
  editor.addEventListener("open", () => {
    const content = editor.querySelector("[contenteditable]");
    const label = field.closest("label");
    const labelText = label?.querySelector("[data-description-label]") ?? label?.firstChild;

    content?.setAttribute("aria-label", labelText?.textContent.trim() ?? "");
    if (content && field.placeholder) content.dataset.placeholder = field.placeholder;
  });
  field.after(editor);
}

export function bindDescriptions(root) {
  for (const field of root.querySelectorAll("[data-inline-description]"))
    activateEditor(field, null, field.dataset.descriptionFormat === RICH_DESCRIPTION);
  for (const button of root.querySelectorAll("[data-format-description]")) {
    const field = button.parentElement.querySelector("textarea");

    button.addEventListener("click", () => activateEditor(field, button, false));
    if (field.dataset.descriptionFormat === RICH_DESCRIPTION) activateEditor(field, button, true);
  }
}

function simpleParagraph(paragraph) {
  return (
    paragraph.localName === "p" &&
    !paragraph.childElementCount &&
    !paragraph.textContent.includes("@UUID[") &&
    paragraph.textContent.length <= descriptionLimit()
  );
}

export function readDescription(form, name = "description") {
  const editor = form.querySelector(`[data-invoice-description="${name}"]`);

  if (!editor) {
    const field = form.querySelector(`[name="${name}"]`);

    return {
      description: field?.value ?? "",
      ...(field?.dataset.descriptionFormat && {
        descriptionFormat: field.dataset.descriptionFormat,
      }),
    };
  }

  const safe = safeDescription(editor.value);

  if (
    editor.closest(".invoices-transaction-details:has([data-custom-table-slot])") &&
    safe.children.length === 1
  ) {
    const paragraph = safe.firstElementChild;

    if (simpleParagraph(paragraph)) return { description: paragraph.textContent };
  }

  return {
    description:
      safe.textContent.trim() || safe.querySelector("img, audio, video") ? safe.innerHTML : "",
    descriptionFormat: RICH_DESCRIPTION,
  };
}
