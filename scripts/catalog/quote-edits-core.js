import { rewardTerm } from "./reward-terms-core.js";

function comparable(lines = []) {
  return lines
    .map(({ tender, tenderId, uuid, item, amount, parameter }) =>
      JSON.stringify([tender ?? tenderId ?? uuid ?? item, parameter ?? Number(amount)]),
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
    ...(String(amount).startsWith("@")
      ? { parameter: amount.slice(1) }
      : { amount: Number(amount) }),
  }));
  return {
    price,
    rewards: rewardSelections
      .map(rewardTerm)
      .map((line) =>
        Object.hasOwn(line, "parameter") ? line : { ...line, amount: Number(line.amount) },
      ),
  };
}
