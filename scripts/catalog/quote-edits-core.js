import { quantityTerm } from "./expression-terms-core.js";

function comparable(lines = []) {
  return lines
    .map(({ tender, tenderId, uuid, item, amount, parameter, expression }) =>
      JSON.stringify([
        tender ?? tenderId ?? uuid ?? item,
        expression ?? parameter ?? Number(amount),
      ]),
    )
    .sort();
}

export function changedTerms(original, edited) {
  return Object.fromEntries(
    ["price", "rewards"].map((key) => [
      key,
      JSON.stringify(comparable(original[key])) !== JSON.stringify(comparable(edited[key])),
    ]),
  );
}

export function editedTerms({ selections, rewardSelections }) {
  const price = selections.map(({ item, tenderId, amount }) => ({
    ...(item ? { item } : { tender: tenderId }),
    ...quantityTerm(amount),
  }));
  return {
    price,
    rewards: rewardSelections.map(({ amount, ...line }) => ({ ...line, ...quantityTerm(amount) })),
  };
}
