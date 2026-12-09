import { recordsFor } from "./statistics.js";

export async function sources() {
  const names = ["Rations", "Pearls", "Ink", "Torches", "Arrows", "Guild", "Temple"];
  const items = [];
  const images = [
    "consumables/grains/breadsticks-crackers-wrapped-ration-brown",
    "commodities/gems/pearls-white",
    "tools/scribal/ink-quill-red",
    "sundries/lights/torch-brown-lit",
    "weapons/ammunition/arrow-simple",
    "sundries/scrolls/scroll-bound-gold",
    "sundries/scrolls/scroll-writing-tan",
  ];
  for (const [index, name] of names.entries()) {
    const item = await foundry.documents.Item.create(
      {
        _id: "StatsTenderSource".slice(0, 14) + String(index).padStart(2, "0"),
        name,
        type: "loot",
        ownership: { default: 2 },
        img: "icons/" + images[index] + ".webp",
      },
      { keepId: true },
    );
    items.push(item.uuid);
  }
  return items;
}

const names = [
  "Gold",
  "Silver",
  "Copper",
  "Platinum",
  "Electrum",
  "Rations",
  "Pearls",
  "Ink",
  "Torches",
  "Arrows",
  "Seal",
  "Seal",
];
const amounts = [1764, 184, 97, 12, 24, 21, 18, 14, 10, 8, 1764, 3];
const paths = ["gp", "sp", "cp", "pp", "ep"];
function fixtureLines(ids, invoice) {
  return names.flatMap((label, i) => {
    const frequency = Math.max(1, 11 - i);
    if (invoice >= frequency) return [];
    const amount = invoice ? 1 : amounts[i] - frequency + 1;
    if (i < 5) return [{ kind: "actor", label, path: "system.currency." + paths[i], amount }];
    return [
      {
        kind: "item",
        label,
        sourceId: ids[i - 5],
        match: { type: "source", value: ids[i - 5] },
        path: "system.quantity",
        amount,
      },
    ];
  });
}
export function rankedRecords(seed, ids) {
  const base = { ...recordsFor(seed, 0)[0].snapshot, actorName: "Mira" };
  return Array.from({ length: 11 }, (_, invoice) => {
    const lines = fixtureLines(ids, invoice);
    const rewards = lines.map((line) => ({
      ...line,
      amount:
        !invoice && ["Gold", "Seal"].includes(line.label) && line.amount > 840
          ? line.amount - 924
          : line.amount,
    }));
    return {
      snapshot: { ...base, lines, rewards },
      payments: [{ day: 6, amounts: lines.map((line) => line.amount) }],
    };
  });
}
