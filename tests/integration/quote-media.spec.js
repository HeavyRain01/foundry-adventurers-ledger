import { chooseServiceImage, dropCatalogDocument } from "./helpers/catalog.js";
import { changeNote, seedDeliveryTable } from "./helpers/delivery-table.js";
import { compose, seedActor, sendOneOff } from "./helpers/invoice.js";
import { readInvoices } from "./helpers/issuance.js";
import { transactionReview } from "./helpers/review.js";
import { expect, test } from "./helpers/world.js";

test("Item descriptions use a Ledger link only for viewers who can open the Item", async ({
  world,
}) => {
  const { gm } = world;
  const seed = await seedActor(gm);
  const uuid = await gm.evaluate(async () => {
    const item = await foundry.documents.Item.create({
      name: "Tavern menu",
      type: "loot",
      ownership: { default: 0 },
    });
    return item.uuid;
  });
  const form = await compose(gm, { ...seed, description: "@UUID[" + uuid + "]{Menu}", amount: 1 });
  const chip = form.locator("[data-description-saved] .invoices-document-link--item");
  await expect(chip).toHaveText("Menu");
  await expect(chip.locator("img")).toBeVisible();
  await form.getByRole("button", { name: "Review transaction" }).click();
  const review = transactionReview(form);
  await expect(review.locator(".invoices-invoice-details__description")).toHaveText("Menu");
  await expect(review.locator(".invoices-document-link, .content-link")).toHaveCount(0);
});

test("a local illustration survives a RollTable draw, quote review and delivery", async ({
  world,
}, info) => {
  const { gm } = world;
  const { actorId } = await seedActor(gm);
  const table = await seedDeliveryTable(gm);
  await changeNote(gm, table, '<p><img src="icons/svg/book.svg" alt="Menu"></p>');
  const form = await compose(gm, { actorId, description: "{{rollTable}}", amount: 1 });
  await chooseServiceImage(form.locator("[data-quote-artwork]"), "icons/svg/coins.svg");
  await dropCatalogDocument(form.locator("[data-custom-table-slot]"), "RollTable." + table);
  await expect(form.locator("[data-description-saved]").getByAltText("Menu")).toBeVisible();
  await form.getByRole("button", { name: "Review transaction" }).click();
  const review = transactionReview(form);
  await expect(review.getByAltText("Menu")).toBeVisible();
  await expect(review.locator("[data-invoice-artwork] img")).toHaveAttribute(
    "src",
    "icons/svg/coins.svg",
  );
  await review.screenshot({ path: info.outputPath("quote-media.png") });
  await sendOneOff(form);
  const [invoice] = await readInvoices(gm);
  expect(invoice.snapshot.description).toContain('src="icons/svg/book.svg"');
  expect(invoice.snapshot.image).toBe("icons/svg/coins.svg");
});
