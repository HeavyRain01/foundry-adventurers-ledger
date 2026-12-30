import { termSides } from "../../../core/adjustments.js";

function amountTrace(side, { name, formula, steps, result: total }, inputs) {
  let missing = false;
  const substitution = formula.replace(/@([a-zA-Z][a-zA-Z0-9_]*)/g, (token, key) => {
    const field = inputs.get(key);
    const inputValue = field?.average ?? (field?.formula || field?.value);

    if (inputValue === undefined || inputValue === "") {
      missing = true;

      return "…";
    }

    const group = /[+*/-]/.test(String(inputValue)) && formula !== token;

    return group ? "(" + inputValue + ")" : inputValue;
  });
  const adjustments = steps.map((percent) => (percent > 0 ? "+" : "") + percent + "%");
  const resolved = missing ? "…" : String(total);

  return {
    side,
    name,
    formula,
    substitution: [formula, resolved, resolved.replace(/^≈/, "")].includes(substitution)
      ? ""
      : substitution,
    adjustment: adjustments.join(" → "),
    result: resolved,
  };
}

export function formulaRows(step, columns, fields) {
  const inputs = new Map(fields.map((field) => [field.name, field]));
  const rows = [];

  for (const [index, side] of termSides.entries()) {
    if (step !== "inputs" && step !== side) continue;
    for (const entry of columns?.[index]?.calculations ?? []) {
      rows.push(amountTrace(side, entry, inputs));
    }
  }
  if (step === "inputs" || step === "presentation") {
    for (const { name, description, value: inputValue, formula } of fields) {
      if (description)
        rows.push({
          side: "description",
          formula: "{{" + name + "}}",
          result: inputValue || formula || "…",
        });
    }
  }

  return rows;
}
