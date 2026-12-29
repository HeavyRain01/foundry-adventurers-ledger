import { quantityTerm } from "../../catalog/expression-terms-core.js";

function comparable(lines = []) {
  return lines
    .map(
      ({
        tender,
        tenderId,
        uuid,
        item,
        itemInput,
        amount,
        parameter,
        expression,
        secret,
        lootTableUuid,
        pulls,
      }) =>
        JSON.stringify([
          secret === true,
          lootTableUuid ? Number(pulls ?? 1) : null,
          tender ?? tenderId ?? uuid ?? lootTableUuid ?? item ?? { itemInput },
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
  const price = selections.map(({ item, itemInput, tenderId, amount }) => ({
    ...(itemInput ? { itemInput } : item ? { item } : { tender: tenderId }),
    ...quantityTerm(amount),
  }));

  return {
    price,
    rewards: rewardSelections.map(({ amount, ...line }) => ({ ...line, ...quantityTerm(amount) })),
  };
}

function groupLines(lines = []) {
  const groups = new Map();

  for (const line of lines) {
    const key = JSON.stringify(
      line.tender ??
        line.tenderId ??
        line.uuid ??
        line.lootTableUuid ??
        line.item ?? { itemInput: line.itemInput },
    );

    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(line);
  }

  return groups;
}

function refreshLines(previous, edited, latest) {
  const original = groupLines(previous);
  const local = groupLines(edited);
  const merged = groupLines(latest);

  for (const key of new Set([...original.keys(), ...local.keys()])) {
    const before = comparable(original.get(key));
    const after = comparable(local.get(key));

    if (JSON.stringify(before) !== JSON.stringify(after)) merged.set(key, local.get(key) ?? []);
  }

  return [...merged.values()].flat();
}

export function refreshedTerms(previous, fields, latest) {
  const local = editedTerms(fields);

  return {
    price: refreshLines(previous.price, local.price, latest.price),
    rewards: refreshLines(previous.rewards, local.rewards, latest.rewards),
  };
}
