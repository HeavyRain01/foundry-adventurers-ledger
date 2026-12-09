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
