import { staticText } from "./static-text.mjs";

const htmlSinks = new Set(["innerHTML", "outerHTML", "insertAdjacentHTML", "write", "writeln"]);
const elementFactories = new Set(["createElement", "createElementNS"]);

function propertyName(member, context) {
  if (!member.computed) return member.property.name;
  return staticText(member.property, context);
}

function inspectMember(context, member) {
  const property = propertyName(member, context);
  if (isTemplateAdapterOperation(context, member, property)) return;
  if (isRichDescriptionOperation(context, member, property)) return;
  if (htmlSinks.has(property)) {
    context.report({ node: member, messageId: "sink" });
  }
  if (!elementFactories.has(property)) return;
  const invocation = member.parent;
  const tagName = invocation.arguments?.[0]?.value;
  if (property === "createElement" && tagName === "canvas") return;
  context.report({ node: member, messageId: "element" });
}

function isRichDescriptionOperation(context, member, property) {
  const filename = context.filename.replaceAll("\\", "/");
  const renderer = filename.endsWith("/scripts/ui/blocks/rich-description/descriptions.js");
  const sanitizer = filename.endsWith("/scripts/infrastructure/foundry/description-html.js");
  const table = filename.endsWith("/scripts/infrastructure/foundry/quotes/table-description.js");
  if (!renderer && !sanitizer && !table) return false;
  if (property === "innerHTML") {
    const writing = member.parent.type === "AssignmentExpression" && member.parent.left === member;
    return (
      !writing &&
      (member.object.name === "safe" || member.object.callee?.name === "safeDescription")
    );
  }
  return (
    property === "createElement" &&
    member.object.name === "document" &&
    (sanitizer ? ["tag", "div", "br", "source"] : renderer ? ["button"] : []).includes(
      member.parent.arguments?.[0]?.name ?? member.parent.arguments?.[0]?.value,
    )
  );
}

function isTemplateAdapterOperation(context, member, property) {
  const filename = context.filename.replaceAll("\\", "/");
  if (!filename.endsWith("/scripts/ui/templates/dom.js")) return false;
  const parent = member.parent;
  if (property === "innerHTML") {
    return (
      parent.type === "AssignmentExpression" &&
      parent.operator === "=" &&
      parent.left === member &&
      member.object.name === "targetElement" &&
      parent.right.type === "AwaitExpression" &&
      parent.right.argument.type === "CallExpression" &&
      parent.right.argument.callee.name === "renderTemplate"
    );
  }
  return (
    property === "createElement" &&
    member.object.name === "document" &&
    parent.type === "CallExpression" &&
    parent.arguments.length === 1 &&
    ["template", "div"].includes(parent.arguments[0].value)
  );
}

export default {
  meta: {
    type: "suggestion",
    schema: [],
    messages: {
      markup: "Move UI markup into a registered Handlebars template.",
      sink: "HTML sinks belong in the template adapter.",
      element: "Audit UI element construction and move fixed structure into templates.",
    },
  },
  create(context) {
    function inspectText(node, text) {
      if (/<\/?[a-z][^>]*>/i.test(text ?? "")) {
        context.report({ node, messageId: "markup" });
      }
    }
    return {
      Literal(node) {
        if (typeof node.value === "string") inspectText(node, node.value);
      },
      TemplateElement(node) {
        inspectText(node, node.value.cooked);
      },
      BinaryExpression(node) {
        inspectText(node, staticText(node, context));
      },
      MemberExpression(node) {
        inspectMember(context, node);
      },
      JSXElement(node) {
        context.report({ node, messageId: "markup" });
      },
    };
  },
};
