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

export async function verifyDeletedTable(pane, gm) {
  const input = pane.locator(".invoices-catalog-inputs__entry").filter({ hasText: "dispatch" });
  const link = input.getByRole("link");
  const id = await link.getAttribute("data-input-table");
  const pages = gm.context().pages();
  await link.click();
  await expect.poll(() => gm.evaluate((key) => game.tables.get(key).sheet.rendered, id)).toBe(true);
  expect(gm.context().pages()).toEqual(pages);
  await gm.evaluate((tableId) => game.tables.get(tableId).sheet.close(), id);
  await gm.evaluate((tableId) => game.tables.get(tableId).delete(), id);
  await link.press("Enter");
  await expect(link).toHaveCount(0);
  await expect(input).toContainText("Unavailable");
}
