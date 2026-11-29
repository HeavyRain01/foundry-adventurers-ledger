import { readFileSync } from "node:fs";
import { LOCALE_PREFIX } from "../../scripts/core/identity.js";

const english = JSON.parse(readFileSync(new URL("../../lang/en.json", import.meta.url), "utf8"));
const localeNamespace = `${LOCALE_PREFIX}.`;
const copyFields = new Set([
  "label",
  "title",
  "hint",
  "textContent",
  "placeholder",
  "message",
  "content",
]);
function hasKey(key) {
  return typeof key.split(".").reduce((entry, part) => entry?.[part], english) === "string";
}
function isUiCopy(node) {
  const parent = node.parent;
  if (parent.type === "Property" && copyFields.has(parent.key.name ?? parent.key.value))
    return true;
  if (parent.type === "AssignmentExpression" && copyFields.has(parent.left.property?.name))
    return true;
  return (
    parent.type === "CallExpression" &&
    ["warn", "error", "info", "Error"].includes(parent.callee.property?.name ?? parent.callee.name)
  );
}
export default {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      missing: "Missing registered translation: {{key}}",
      copy: "Localize user-facing text through the registered translation dictionary.",
    },
  },
  create(context) {
    return {
      Literal(node) {
        if (typeof node.value !== "string") return;
        const parent = node.parent;
        const isTranslate =
          parent.type === "CallExpression" &&
          ["t", "translate"].includes(parent.callee.name) &&
          parent.arguments[0] === node;
        const key = isTranslate
          ? `${localeNamespace}${node.value}`
          : node.value.startsWith(localeNamespace)
            ? node.value
            : null;
        if (key && !hasKey(key)) context.report({ node, messageId: "missing", data: { key } });
        if (!key && /[A-Za-z]/.test(node.value) && isUiCopy(node))
          context.report({ node, messageId: "copy" });
      },
      TemplateLiteral(node) {
        if (node.quasis[0]?.value.cooked?.startsWith(localeNamespace)) return;
        if (isUiCopy(node) && node.quasis.some((part) => /[A-Za-z]{3}/.test(part.value.cooked)))
          context.report({ node, messageId: "copy" });
      },
    };
  },
};
