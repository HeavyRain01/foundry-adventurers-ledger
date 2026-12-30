import { expect } from "../helpers/world.js";

export const inventory = (gm) =>
  gm.evaluate(() =>
    game.journal.contents.flatMap((j) => {
      const row = j.getFlag("adventurers-ledger", "catalogEntry");

      return row ? [{ ...row, id: j.id }] : [];
    }),
  );

export async function verifyFresh(gm) {
  const rows = await inventory(gm);

  expect(rows).toHaveLength(30);

  const find = (name) => rows.find((r) => r.name === name);
  const bed = find("Overnight stay");

  expect(bed.variations).toHaveLength(2);
  expect(bed.terms.price[0].expression).toBe("5 * @nights");

  const meal = find("Hot meal");
  const link = find("Inn").links.find((r) => r.attachment.serviceId === meal.id);

  expect(link.attachment.terms.inputs[0].options).toContain("fish soup");
  expect(link.overrides[0].variantId).toBe(meal.variations[0].id);

  const saved = await gm.evaluate(() =>
    game.settings.get("adventurers-ledger", "defaultCategoryId"),
  );

  expect(saved).toBe(find("General").id);

  const table = find("Odd job payout").parameters[0].tableId;

  expect(await gm.evaluate((id) => game.tables.get(id).results.size, table)).toBe(4);
}

export async function captureNarrow(dialog, info) {
  await dialog.evaluate((el) => {
    el.style.width = "326px";
  });
  await dialog.screenshot({ path: info.outputPath("narrow.png") });
}
