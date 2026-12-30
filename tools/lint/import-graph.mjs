import { posix } from "node:path";
import { readImports } from "./import-sources.mjs";

function isPureModule(filename) {
  return (
    filename.startsWith("core/") ||
    filename.endsWith("-core.js") ||
    filename === "domains/scheduling/series-summary.js"
  );
}

const SCHEDULE_HOSTS = new Set([
  "ui/compose/transaction.js",
  "ui/shared/shared-actions.js",
  "ui/scheduling/schedule-composer.js",
]);

const CURRENCY_HOSTS = new Set([
  "ui/workspace/manager.js",
  "ui/individual/recipient-invoice.js",
  "ui/catalog/catalog-editor-context.js",
]);

function transactionViolation(importer, dependency) {
  if (
    importer.startsWith("ui/") &&
    dependency.startsWith("domains/transactions/shared/") &&
    !isPureModule(dependency)
  )
    return "Shared transaction commands must come through runtime";
  if (
    importer.startsWith("ui/individual/") &&
    dependency.startsWith("domains/transactions/") &&
    !isPureModule(dependency)
  )
    return "Individual invoice views must receive commands through runtime";
  if (importer.startsWith("domains/transactions/") && dependency.startsWith("invoices/"))
    return "Transactions cannot depend on legacy invoice modules";

  return null;
}

function capabilityViolation(importer, dependency) {
  if (importer.startsWith("ui/blocks/") && /^ui\/(catalog|compose)\//.test(dependency))
    return "Shared controls cannot import catalog or Compose hosts";
  if (importer.startsWith("ui/currencies/")) {
    if (dependency.endsWith("-service.js") || dependency.startsWith("infrastructure/systems/"))
      return "Currency views receive commands and provider capabilities through adapters";
    if (CURRENCY_HOSTS.has(dependency)) return "Currency controls cannot import their hosts";
  }
  if (importer.startsWith("domains/currencies/") && !isPureModule(dependency))
    return "Currencies must receive settings and commands through injection";
  if (importer.startsWith("ui/notifications/") && dependency.endsWith("-service.js"))
    return "Notification views must receive services through runtime";
  if (importer.startsWith("domains/notifications/") && !isPureModule(dependency))
    return "Notifications must receive commands and adapters through injection";
  if (importer.startsWith("ui/history/") && dependency.endsWith("-service.js"))
    return "History views must receive services through runtime";
  if (
    importer.startsWith("domains/reporting/") &&
    (dependency.startsWith("invoices/") || dependency.startsWith("domains/transactions/")) &&
    !isPureModule(dependency)
  )
    return "Reporting must receive transaction adapters and commands through injection";
  if (importer === "ui/scheduling/schedule-editor.js" && SCHEDULE_HOSTS.has(dependency))
    return "The schedule editor must receive its host through injection";

  return transactionViolation(importer, dependency);
}

function boundaryViolation(importer, dependency) {
  const capability = capabilityViolation(importer, dependency);

  if (capability) return capability;
  if (importer.startsWith("domains/") && dependency.startsWith("infrastructure/")) {
    return "Domains must receive infrastructure through injection";
  }
  if (isPureModule(importer) && !isPureModule(dependency)) {
    return "Pure modules cannot import runtime adapters";
  }
  if (importer.startsWith("core/") && !dependency.startsWith("core/")) {
    return "Shared core cannot import a feature or runtime adapter";
  }
  if (dependency.startsWith("controllers/") && !importer.startsWith("runtime/")) {
    return "Only runtime can assemble controllers";
  }
  if (
    importer.startsWith("controllers/") &&
    (!isPureModule(dependency) || dependency.startsWith("infrastructure/"))
  ) {
    return "Controllers must receive services and views through injection";
  }
  if (importer.endsWith("-service.js") && /(^|\/)foundry-/.test(dependency)) {
    return "Services must receive Foundry adapters through injection";
  }

  const isFeature = importer.includes("/") && !/^(ui|runtime)\//.test(importer);

  if (isFeature && /^(ui|runtime)\//.test(dependency)) {
    return "Feature modules cannot import UI or runtime orchestration";
  }

  return null;
}

function resolveImport(importer, imported, sources, diagnostics) {
  const report = (message) => diagnostics.push(`${importer}:${imported.line}: ${message}`);

  if (typeof imported.path !== "string") {
    report("Computed imports require an explicit, statically checkable module path");

    return null;
  }
  if (!imported.path.startsWith("./") && !imported.path.startsWith("../")) {
    report(`Runtime import must be relative: ${imported.path}`);

    return null;
  }

  const dependency = posix.normalize(posix.join(posix.dirname(importer), imported.path));

  if (!sources.has(dependency)) {
    report(`Missing runtime module: ${imported.path}`);

    return null;
  }

  const violation = boundaryViolation(importer, dependency);

  if (violation) report(`${violation}: ${dependency}`);

  return dependency;
}

function visitModule(filename, graph, visited, active, diagnostics) {
  if (active.has(filename)) {
    const cycle = [...active].slice([...active].indexOf(filename));

    diagnostics.push(`Import cycle: ${[...cycle, filename].join(" -> ")}`);

    return;
  }
  if (visited.has(filename)) return;
  active.add(filename);
  for (const dependency of graph.get(filename) ?? []) {
    visitModule(dependency, graph, visited, active, diagnostics);
  }
  active.delete(filename);
  visited.add(filename);
}

export function inspectImports(sources) {
  const diagnostics = [];
  const graph = new Map();

  for (const [filename, source] of sources) {
    const dependencies = readImports(source, filename)
      .map((imported) => resolveImport(filename, imported, sources, diagnostics))
      .filter(Boolean);

    graph.set(filename, dependencies);
  }

  const visited = new Set();

  for (const filename of graph.keys()) {
    visitModule(filename, graph, visited, new Set(), diagnostics);
  }

  return diagnostics;
}
