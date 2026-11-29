import { escapeDescription, RICH_DESCRIPTION } from "../core/description.js";
import { LOCALE_PREFIX } from "../core/identity.js";

const FORMATTING = new Set([
  "p",
  "br",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "s",
  "del",
  "mark",
  "ul",
  "ol",
  "li",
  "blockquote",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "hr",
  "code",
  "pre",
  "sub",
  "sup",
]);
const OMIT = new Set(["script", "style", "iframe", "object", "embed", "template"]);

function externalLink(href) {
  try {
    const url = new URL(href);
    return ["http:", "https:", "mailto:"].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

function safeChildren(source, target) {
  for (const child of source.childNodes) {
    if (child.nodeType === Node.TEXT_NODE) {
      target.append(document.createTextNode(child.textContent));
      continue;
    }
    if (OMIT.has(child.localName)) continue;
    const href = child.localName === "a" && externalLink(child.getAttribute("href"));
    const uuid = child.localName === "a" && child.getAttribute("data-uuid");
    if (uuid) {
      target.append(document.createTextNode(`@UUID[${uuid}]{${child.textContent}}`));
      continue;
    }
    const tag = href ? "a" : child.localName;
    // Reconstruct only allowlisted formatting elements from the description.
    const container = href || FORMATTING.has(tag) ? document.createElement(tag) : target;
    if (href) {
      container.href = href;
      container.target = "_blank";
      container.rel = "noopener noreferrer";
    }
    safeChildren(child, container);
    if (container !== target) target.append(container);
  }
}

function safeDescription(html) {
  const fragment = document.createElement("div");
  const parsed = new DOMParser().parseFromString(html, "text/html");
  safeChildren(parsed.body, fragment);
  return fragment;
}

export function descriptionExcerpt(description = "", format) {
  const text = format === RICH_DESCRIPTION ? safeDescription(description).textContent : description;
  return text.replace(/@UUID\[[^\]]+\](?:\{([^}]+)\})?/g, (token, label) => label ?? "");
}

async function uuidLink(uuid, label) {
  const target = await foundry.utils.fromUuid(uuid).catch(() => null);
  if (!target?.visible || !target.sheet)
    return document.createTextNode(label ?? game.i18n.localize(LOCALE_PREFIX + ".Unavailable"));
  // Build an interactive link only after the native visibility check.
  const link = document.createElement("button");
  link.type = "button";
  link.className = "invoices-document-link";
  link.textContent = label || target.name;
  link.addEventListener("click", () => {
    if (target.visible) void target.sheet.render({ force: true });
  });
  return link;
}

async function documentLinks(root) {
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
      fragment.append(text.slice(offset, index), await uuidLink(uuid, label));
      offset = index + token.length;
    }
    fragment.append(text.slice(offset));
    node.replaceWith(fragment);
  }
}

export async function renderDescriptions(root) {
  for (const target of root.querySelectorAll('[data-description-format="html"]:not(textarea)')) {
    const safe = safeDescription(target.textContent);
    await documentLinks(safe);
    target.replaceChildren(...safe.childNodes);
  }
}

function activateEditor(field, button, html) {
  if (field.hidden) return;
  const { HTMLProseMirrorElement } = foundry.applications.elements;
  // Serialize the reconstructed, allowlisted content for Foundry's editor.
  const initial = html ? safeDescription(field.value).innerHTML : escapeDescription(field.value);
  const editor = HTMLProseMirrorElement.create({ name: field.name, value: initial });
  field.disabled = field.hidden = true;
  button.hidden = true;
  editor.dataset.invoiceDescription = field.name;
  editor.addEventListener("open", () => {
    const content = editor.querySelector("[contenteditable]");
    const label = field.closest("label");
    content?.setAttribute("aria-label", label?.firstChild.textContent.trim() ?? "");
  });
  field.after(editor);
}

export function bindDescriptions(root) {
  for (const button of root.querySelectorAll("[data-format-description]")) {
    const field = button.parentElement.querySelector("textarea");
    button.addEventListener("click", () => activateEditor(field, button, false));
    if (field.dataset.descriptionFormat === RICH_DESCRIPTION) activateEditor(field, button, true);
  }
}

export function readDescription(form, name = "description") {
  const editor = form.querySelector(`[data-invoice-description="${name}"]`);
  if (!editor) return { description: form.elements.namedItem(name)?.value ?? "" };
  const safe = safeDescription(editor.value);
  return {
    description: safe.textContent.trim() ? safe.innerHTML : "",
    descriptionFormat: RICH_DESCRIPTION,
  };
}
