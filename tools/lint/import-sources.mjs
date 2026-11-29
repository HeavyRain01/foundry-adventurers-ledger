import { Linter } from "eslint";

export function importVisitors(imports) {
  const collect = (node) => {
    const specifier = node.source;
    const path = specifier.type === "Literal" ? specifier.value : null;
    imports.push({ path, line: node.loc.start.line });
  };
  return {
    ImportDeclaration: collect,
    ExportNamedDeclaration: (node) => node.source && collect(node),
    ExportAllDeclaration: collect,
    ImportExpression: collect,
  };
}

export function readImports(source, filename) {
  const imports = [];
  const rule = { meta: { schema: [] }, create: () => importVisitors(imports) };
  const diagnostics = new Linter().verify(source, {
    plugins: { imports: { rules: { collect: rule } } },
    rules: { "imports/collect": "error" },
  });
  if (diagnostics.length) throw Error(`${filename}: ${diagnostics[0].message}`);
  return imports;
}
