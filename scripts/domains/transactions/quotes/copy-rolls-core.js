import { tenderKey } from "../../currencies/tenders/tender-core.js";

function matches(line, original, source) {
  if (line.name !== original.name || line.expression !== original.expression) return false;

  const previous = original[source];

  if (line.uuid) return line.uuid === previous.sourceId;

  const tender = line.item ?? JSON.parse(line.tenderId);

  if (previous.kind === "currency") return tender.match?.value === previous.sourceId;

  return tenderKey(tender) === tenderKey(previous);
}

export function originalRollSteps(line, saved, source) {
  return saved.find((row) => matches(line, row, source))?.steps;
}

function restoreSteps(lines, saved, source) {
  for (const line of lines) {
    const steps = originalRollSteps(line, saved, source);

    if (steps && !line.steps) line.steps = [...steps];
  }
}

// A mass quote keeps the original dice and any rounding already attached to a rolled line.
// Fixed rows are already issued amounts. A fresh manual adjustment takes precedence.
export function restoreRollPlan(plan, saved) {
  plan.formulas = plan.formulas.map(
    (input) => saved.formulas.find((row) => row.name === input.name) ?? input,
  );
  restoreSteps(plan.charges, saved.charges, "tender");
  restoreSteps(plan.rewards, saved.rewards ?? [], "reward");
}
