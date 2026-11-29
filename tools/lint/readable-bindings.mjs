const vagueNames = new Set([
  "data",
  "value",
  "temp",
  "result",
  "obj",
  "arr",
  "ctx",
  "evt",
  "cb",
  "fn",
  "bg",
]);

function namingProblem(name) {
  if (name.length <= 2 || vagueNames.has(name)) return "descriptive";
  if (!/^(?:[a-z][a-zA-Z0-9]*|[A-Z][a-zA-Z0-9]*|[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*)$/.test(name)) {
    return "casing";
  }
  return null;
}

function inspectBindings(context) {
  const inspected = new Set();
  for (const scope of context.sourceCode.scopeManager.scopes) {
    for (const variable of scope.variables) {
      for (const identifier of variable.identifiers) {
        if (inspected.has(identifier)) continue;
        inspected.add(identifier);
        const messageId = namingProblem(identifier.name);
        if (messageId)
          context.report({ node: identifier, messageId, data: { name: identifier.name } });
      }
    }
  }
}

export default {
  meta: {
    type: "suggestion",
    schema: [],
    messages: {
      descriptive:
        "Use a descriptive domain name instead of '{{name}}'; alias external bindings locally.",
      casing: "Use camelCase, PascalCase or UPPER_SNAKE_CASE for '{{name}}'.",
    },
  },
  create: (context) => ({ "Program:exit": () => inspectBindings(context) }),
};
