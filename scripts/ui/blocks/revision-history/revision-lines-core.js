import { tenderKey } from "../../../domains/currencies/tenders/tender-core.js";

function identity(line) {
  if (typeof line !== "object" || !line) return line;

  const match = line.item?.match ?? line.match;

  return (
    line.tender ??
    line.tenderId ??
    line.uuid ??
    line.sourceId ??
    (match?.type === "source" ? match.value : undefined) ??
    line.id ??
    line.attachment?.id ??
    line.actorId ??
    (line.kind || match ? tenderKey(line) : line.name)
  );
}

// Reserve exact matches first so duplicates cannot steal an unchanged counterpart.
export function changedLines(before = [], after = []) {
  const available = [...after];
  const remaining = before.filter((left) => {
    const index = available.findIndex((right) => JSON.stringify(right) === JSON.stringify(left));

    if (index < 0) return true;
    available.splice(index, 1);

    return false;
  });
  const pairs = remaining.map((left) => {
    const index = available.findIndex((right) => identity(left) === identity(right));

    return [left, index < 0 ? undefined : available.splice(index, 1)[0]];
  });

  return [...pairs, ...available.map((right) => [undefined, right])];
}
