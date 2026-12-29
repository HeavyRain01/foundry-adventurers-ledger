import { RICH_DESCRIPTION } from "../core/description.js";
import { interpolateDescription } from "../domains/catalog/catalog-terms-core.js";
import { safeDescription, textDescription } from "./description-html.js";

function resultPart(tableRow) {
  if (tableRow.type !== "text") return { value: tableRow.name };
  const safe = safeDescription(tableRow.description ?? "");
  if (
    safe.children.length === 1 &&
    safe.firstElementChild.matches("p") &&
    safe.textContent.trim() === safe.firstElementChild.textContent.trim()
  )
    safe.firstElementChild.replaceWith(...safe.firstElementChild.childNodes);
  const plainText = safe.textContent.trim();
  if (!plainText && !safe.querySelector("hr, br, img, audio, video"))
    return { value: tableRow.name };
  const formatted = safe.childElementCount || plainText.includes("@UUID[");
  return { value: plainText, ...(formatted && { html: safe.innerHTML }) };
}

export function tableResult(results) {
  const parts = results.map(resultPart).filter((part) => part.value || part.html);
  if (!parts.length) return null;
  const plainText = parts.map((part) => part.value).join("\n");
  if (!parts.some((part) => part.html)) return plainText;
  const safe = textDescription("");
  for (const [index, part] of parts.entries()) {
    if (index) safe.append(...textDescription("\n").childNodes);
    const fragment = part.html ? safeDescription(part.html) : textDescription(part.value);
    safe.append(...fragment.childNodes);
  }
  return { value: plainText, html: safe.innerHTML };
}

function replaceTokens(node, inputs, draws, allowUnresolved) {
  const fragment = document.createDocumentFragment();
  const text = node.textContent;
  let offset = 0;
  for (const match of text.matchAll(/\{\{([a-zA-Z][a-zA-Z0-9_]*)\}\}/g)) {
    const [token, name] = match;
    fragment.append(text.slice(offset, match.index));
    if (Object.hasOwn(draws, name) && draws[name].html)
      fragment.append(...safeDescription(draws[name].html).childNodes);
    else if (Object.hasOwn(inputs, name)) fragment.append(String(inputs[name]));
    else if (allowUnresolved) fragment.append(token);
    else return false;
    offset = match.index + token.length;
  }
  if (offset) {
    fragment.append(text.slice(offset));
    node.replaceWith(fragment);
  }
  return true;
}

function liftBlockContent(safe) {
  const paragraphs = "p,h1,h2,h3,h4,h5,h6,pre";
  for (const block of safe.querySelectorAll(paragraphs + ",ul,ol,table,blockquote,hr")) {
    const paragraph = block.parentElement?.closest(paragraphs);
    if (!paragraph) continue;
    const range = document.createRange();
    range.selectNodeContents(paragraph);
    range.setEndBefore(block);
    const before = paragraph.cloneNode(false);
    before.append(range.extractContents());
    if (before.textContent || before.querySelector("br, img, audio, video"))
      paragraph.before(before);
    paragraph.before(block);
    if (
      !paragraph.textContent &&
      !paragraph.querySelector("br, hr, table, ol, ul, img, audio, video")
    )
      paragraph.remove();
  }
}

export function resolveDrawDescription(text, inputs, format, draws, allowUnresolved = false) {
  const rich = Object.entries(draws).some(
    ([name, draw]) => draw.html && text.includes("{{" + name + "}}"),
  );
  if (!rich)
    return {
      description: interpolateDescription(text, inputs, format, allowUnresolved),
      descriptionFormat: format,
    };
  const safe = format === RICH_DESCRIPTION ? safeDescription(text) : textDescription(text);
  const walker = document.createTreeWalker(safe, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  if (!nodes.every((node) => replaceTokens(node, inputs, draws, allowUnresolved)))
    return { description: null };
  liftBlockContent(safe);
  return { description: safe.innerHTML, descriptionFormat: RICH_DESCRIPTION };
}
