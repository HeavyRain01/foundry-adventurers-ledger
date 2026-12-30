import { matchPaneWidth } from "../helpers/place-detail.js";
import { sizeComposePane } from "../helpers/compose-pane.js";
import { root, setup, send } from "../helpers/shared-flow.js";
import { chooseServiceImage, dropCatalogDocument } from "../helpers/catalog.js";
import { changeNote, seedDeliveryTable } from "../helpers/delivery-table.js";
import { compose, seedActor, sendOneOff, incoming } from "../helpers/invoice.js";
import { readInvoices } from "../helpers/issuance.js";
import { transactionReview } from "../helpers/review.js";
import { expect, test } from "../helpers/world.js";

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
  await expect(review.locator("[data-invoice-artwork]")).toHaveCount(0);
  await expect(review.locator(".invoices-invoice-details__description")).toHaveText("Menu");
  await expect(review.locator(".invoices-document-link, .content-link")).toHaveCount(0);
});

test("a local illustration survives a RollTable draw, quote review and delivery", async ({
  world,
}, info) => {
  const { gm } = world;
  const { actorId } = await seedActor(gm);
  const payer = await world.open("Payer");
  const table = await seedDeliveryTable(gm);
  await changeNote(gm, table, '<p><img src="icons/svg/book.svg" alt="Menu"></p>');
  const form = await compose(gm, { actorId, description: "{{rollTable}}", amount: 1 });
  await chooseServiceImage(form.locator("[data-quote-artwork]"), "icons/svg/coins.svg");
  await dropCatalogDocument(form.locator("[data-custom-table-slot]"), "RollTable." + table);
  await expect(form.locator("[data-description-saved]").getByAltText("Menu")).toBeVisible();
  await form.getByRole("button", { name: "Review transaction" }).click();
  const review = transactionReview(form);
  await expect(review.getByAltText("Menu")).toBeVisible();
  await checkPreview(review);
  await sizeComposePane(review, 740);
  await review.screenshot({ path: info.outputPath("quote-media.png") });
  await sendOneOff(form);
  await capturePlayerImage(incoming(payer), info, "individual-artwork");
  const [invoice] = await readInvoices(gm);
  expect(invoice.snapshot.description).toContain('src="icons/svg/book.svg"');
  expect(invoice.snapshot.image).toBe("icons/svg/coins.svg");
});

async function checkPreview(review) {
  const gm = review.page();
  await expect(review.locator("[data-invoice-artwork] img")).toHaveAttribute(
    "src",
    "icons/svg/coins.svg",
  );
  const preview = review.locator("[data-invoice-artwork] button");
  await expect(preview).toHaveCSS("width", "68px");
  await preview.click();
  await gm.locator(".image-popout").getByRole("button", { name: "Close Window" }).click();
  await expect(preview).toBeFocused();
}

async function capturePlayerImage(panel, info, name) {
  const pane = panel.locator("xpath=ancestor::*[@data-manager-panel][1]");
  await expect(panel.locator("[data-invoice-artwork] button")).toHaveCSS("width", "68px");
  await matchPaneWidth(pane, panel.page(), 594);
  await expect
    .poll(() => pane.evaluate((node) => node.scrollWidth - node.clientWidth))
    .toBeLessThan(2);
  await pane.screenshot({ path: info.outputPath(name + ".png") });
}

test("A custom shared quote has the same clickable header in a player's Ledger", async ({
  world,
}, info) => {
  const flow = await setup(world, true);
  await chooseServiceImage(flow.form.locator("[data-quote-artwork]"), "icons/svg/coins.svg");
  await send(flow);
  const panel = root(flow.player);
  const art = panel.locator("[data-invoice-artwork] button");
  await expect(art).toHaveCSS("width", "68px");
  await expect(art).toHaveCSS("height", "68px");
  await capturePlayerImage(panel, info, "party-artwork");
  await art.click();
  const popout = flow.player.locator(".image-popout");
  await expect(popout.locator("figure img")).toHaveAttribute("src", "icons/svg/coins.svg");
  await popout.getByRole("button", { name: "Close Window" }).click();
  await expect(art).toBeFocused();
});
