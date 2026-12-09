import { expect } from "./world.js";
import { readInvoices } from "./issuance.js";

export async function seedDeliveryTable(gm) {
  return gm.evaluate(async () => {
    const table = await foundry.documents.RollTable.create({
      name: "Courier delivery notes",
      formula: "1d1",
      results: [{ type: "text", description: "<p>Use the gate</p>", range: [1, 1] }],
    });
    return table.id;
  });
}

export async function changeNote(gm, tableId, description) {
  await gm.evaluate(
    async ({ tableId, description }) => {
      await game.tables.get(tableId).results.contents[0].update({ description });
    },
    { tableId, description },
  );
}

export async function checkIssuedDelivery(gm, reviewed) {
  const [issued] = await readInvoices(gm);
  expect(issued.snapshot.description).toContain(
    `<strong>${reviewed.replaceAll("stairs", "<em>stairs</em>")}</strong>`,
  );
  expect(issued.snapshot.catalog.inputs).toEqual({ parcels: 3, deliveryNote: "Use the stairs" });
  expect(issued.snapshot.lines.map(({ amount }) => amount)).toEqual([3, 2]);
  expect(issued.snapshot.rewards.map(({ amount }) => amount)).toEqual([2, 1]);
}
