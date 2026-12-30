import { RICH_DESCRIPTION } from "../../core/description.js";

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
  "table",
  "thead",
  "tbody",
  "tfoot",
  "tr",
  "td",
  "th",
  "caption",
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
  "figure",
  "figcaption",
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

function assetPath(path) {
  if (!path?.trim()) return null;
  try {
    const url = new URL(path, document.baseURI);

    return url.origin === window.location.origin && ["http:", "https:"].includes(url.protocol)
      ? path
      : null;
  } catch {
    return null;
  }
}

function appendMedia(source, target) {
  const tag = source.localName;

  if (!["img", "audio", "video"].includes(tag)) return false;

  const path = assetPath(source.getAttribute("src"));
  const media = document.createElement(tag);

  if (path) media.setAttribute("src", path);
  if (tag === "img") media.alt = source.getAttribute("alt") ?? "";
  else {
    media.controls = true;
    media.preload = "none";
    for (const candidate of source.querySelectorAll(":scope > source")) {
      const alternative = assetPath(candidate.getAttribute("src"));

      if (!alternative) continue;

      const child = document.createElement("source");

      child.setAttribute("src", alternative);
      media.append(child);
    }
  }
  if (path || media.childElementCount) target.append(media);

  return true;
}

function safeChildren(source, target) {
  for (const child of source.childNodes) {
    if (child.nodeType === Node.TEXT_NODE) {
      target.append(document.createTextNode(child.textContent));
      continue;
    }
    if (OMIT.has(child.localName) || appendMedia(child, target)) continue;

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

export function safeDescription(html) {
  const fragment = document.createElement("div");
  const parsed = new DOMParser().parseFromString(html, "text/html");

  safeChildren(parsed.body, fragment);

  return fragment;
}

export function textDescription(text) {
  const safe = document.createElement("div");

  for (const [index, line] of text.split(/\r?\n/).entries()) {
    if (index) safe.append(document.createElement("br"));
    safe.append(line);
  }

  return safe;
}

export function journalDescription(description, format) {
  const safe =
    format === RICH_DESCRIPTION ? safeDescription(description) : textDescription(description);

  return { text: safe.textContent.trim(), html: safe.innerHTML };
}
