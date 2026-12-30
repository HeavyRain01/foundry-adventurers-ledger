import { expect } from "../helpers/world.js";
import { recordsFor } from "../helpers/statistics.js";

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

async function checkFilterOrder(block, width) {
  const controls = block.locator(".invoices-filter-block__controls");
  const order = await controls
    .locator(
      '[data-stat="range"], [data-tender-picker], [data-report-display], [role="radiogroup"], [data-stat="user"], [data-stat="actor"]',
    )
    .evaluateAll((nodes) =>
      nodes.map(
        (node) => node.dataset.stat ?? node.getAttribute("role") ?? Object.keys(node.dataset)[0],
      ),
    );
  expect(order).toEqual([
    "range",
    "tenderPicker",
    "reportDisplay",
    "radiogroup",
    ...(width === 828 ? ["user"] : []),
    "actor",
  ]);
  await expect(controls.getByRole("combobox", { name: "Actor", exact: true })).toBeVisible();
  await expect(controls.locator("[data-history-link]:not([data-tender-reference])")).toHaveCount(0);
}

export async function captureFilters(stats, width, info) {
  const block = stats.locator(".invoices-filter-block");
  await checkFilterOrder(block, width);
  if (width === 828) {
    const range = await block.getByLabel("Date range").boundingBox();
    const search = await block.getByRole("searchbox").boundingBox();
    expect(Math.abs(range.y - search.y)).toBeLessThan(2);
    const display = await block.locator("[data-report-display]").boundingBox();
    expect(display.y).toBeLessThan(range.y + range.height);
  } else {
    const mode = await block.getByRole("radiogroup").boundingBox();
    const actor = await block.locator('[data-stat="actor"]').boundingBox();
    expect(actor.y).toBeLessThan(mode.y + mode.height);
    expect(actor.x).toBeGreaterThanOrEqual(mode.x + mode.width);
  }
  await block.screenshot({
    path: info.outputPath("filters-" + width + ".png"),
    style: "#notifications, #tooltip { visibility: hidden; }",
  });
}
