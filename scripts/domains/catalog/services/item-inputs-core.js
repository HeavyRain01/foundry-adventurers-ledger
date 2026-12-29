export function itemLink({ uuid, name }) {
  return "@UUID[" + uuid + "]{" + name.replaceAll("}", "｝").replaceAll("@UUID[", "＠UUID[") + "}";
}

export function resolveItemTerms(terms, items) {
  const resolved = { ...terms };

  for (const key of ["price", "rewards"]) {
    if (!terms[key]) continue;
    resolved[key] = [];
    for (const line of terms[key]) {
      if (!line.itemInput) {
        resolved[key].push(line);
        continue;
      }

      const { itemInput, ...quantity } = line;
      const source = items.get(itemInput);

      if (!source || (key === "price" && !source.item)) return null;
      resolved[key].push({
        ...quantity,
        ...(key === "price" ? { item: source.item } : { uuid: source.uuid }),
      });
    }
  }

  return resolved;
}
