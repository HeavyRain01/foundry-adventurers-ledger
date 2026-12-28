export const RICH_DESCRIPTION = "html";

export function escapeDescription(text) {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function interpolateDescription(text, inputs, format, allowUnresolved = false) {
  let valid = true;
  const description = text.replace(/\{\{([a-zA-Z][a-zA-Z0-9_]*)\}\}/g, (token, parameter) => {
    if (Object.hasOwn(inputs, parameter))
      return format === RICH_DESCRIPTION
        ? escapeDescription(inputs[parameter])
        : String(inputs[parameter]);
    valid = false;

    return token;
  });

  return valid || allowUnresolved ? description : null;
}

const DESCRIPTION_LIMIT = Object.freeze({ PLAIN: 500, RICH: 8000 });

export function descriptionLimit(format) {
  return format === RICH_DESCRIPTION ? DESCRIPTION_LIMIT.RICH : DESCRIPTION_LIMIT.PLAIN;
}
