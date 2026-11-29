export function staticText(node, context, depth = 0) {
  if (!node || depth > 8) return null;
  if (node.type === "Literal" && typeof node.value === "string") return node.value;
  if (node.type === "BinaryExpression" && node.operator === "+") {
    const leftText = staticText(node.left, context, depth + 1);
    const rightText = staticText(node.right, context, depth + 1);
    return leftText === null || rightText === null ? null : leftText + rightText;
  }
  if (node.type === "Identifier") {
    let scope = context.sourceCode.getScope(node);
    while (scope) {
      const binding = scope.set.get(node.name);
      if (binding) return staticText(binding.defs[0]?.node?.init, context, depth + 1);
      scope = scope.upper;
    }
  }
  return null;
}
