import {
  addNamedEntry,
  addParameter,
  dropCatalogDocument,
  openCatalog,
  selectEntry,
  saveEntry,
  serviceDescription,
} from "./helpers/catalog.js";
import { selectPlaceService } from "./helpers/place-switch.js";
import { openComposePane, sizeComposePane } from "./helpers/compose-pane.js";
import { incoming, seedActor } from "./helpers/invoice.js";
import { seedDndItems } from "./helpers/payment.js";
import { chooseRecipient } from "./helpers/recipients.js";
import { transactionReview } from "./helpers/review.js";
import { expect, test } from "./helpers/world.js";

async function configureItems(form, source, info) {
  await addParameter(form, "parcels", "number");
  await addParameter(form, "cost", "inlineRoll");
  await form.getByRole("textbox", { name: "Formula at delivery" }).fill("1d1 + 1");
  await addParameter(form, "note", "text");
  await serviceDescription(form).fill("Delivery {{cost}}");
  await dropCatalogDocument(form.locator("[data-item-drop]"), source);
  await dropCatalogDocument(form.locator("[data-reward-drop]"), source);
  const price = form.locator("[data-catalog-prices]");
  const reward = form.locator("[data-rewards]");
  const quantity = price.locator("[data-item-quantity]");
  await quantity.fill("@");
  await expect(price.locator("[data-option]")).toHaveCount(2);
  await quantity.fill("@pa");
  await quantity.press("ArrowDown");
  await price
    .locator("[data-input-suggestions]")
    .screenshot({ path: info.outputPath("number.png") });
  await quantity.press("Enter");
  await expect(quantity).toHaveValue("@parcels");
  await reward.locator("[data-item-quantity]").fill("@co");
  await reward.locator("[data-option=cost]").click();
  await expect(reward.locator("[data-item-quantity]")).toHaveValue("@cost");
}

async function editCounts(pane, info) {
  const count = pane.getByLabel("parcels", { exact: true });
  const price = pane.locator("[data-catalog-prices] [data-item-quantity]");
  const reward = pane.locator("[data-rewards] [data-item-quantity]");
  await pane.getByLabel("note", { exact: true }).fill("Rush");
  await count.fill("3");
  await expect(price).toHaveValue("3");
  await expect(reward).toHaveValue("@cost");
  const terms = pane.locator(".invoices-transaction-terms");
  await terms.screenshot({ path: info.outputPath("counts.png") });
  await price.fill("8");
  await terms.screenshot({ path: info.outputPath("edited.png") });
  await count.fill("4");
  await expect(price).toHaveValue("8");
  await pane.getByRole("button", { name: "Restore original price" }).click();
  await expect(price).toHaveValue("4");
  await reward.fill("@parcels");
  await reward.press("Tab");
  await expect(reward).toHaveValue("4");
  await price.fill("@cost");
  await price.press("Tab");
  await pane.getByRole("button", { name: "Review transaction" }).click();
  const review = transactionReview(pane);
  await expect(review.locator("[data-roll-formula]")).toHaveText("1d1 + 1");
  await expect(review.locator(".invoices-reward-indicator strong")).toHaveText("+4");
  await review.getByRole("button", { name: "Back to edit" }).click();
  await pane.getByRole("button", { name: "Restore original rewards" }).click();
}

test("Dropped items follow Number and Inline roll quantities on both sides", async ({
  world,
}, info) => {
  const { gm } = world;
  const seed = await seedActor(gm);
  const { source, second } = await seedDndItems(gm, seed.actorId);
  const payer = await world.open("Payer");
  const manager = await openCatalog(gm);
  await addNamedEntry(manager, "Service", "Exchange", (form) => configureItems(form, source, info));
  const pane = await openComposePane(gm);
  await pane.getByRole("radio", { name: "Service quote" }).check();
  await selectEntry(pane, "Service", /^Exchange/);
  await chooseRecipient(pane, seed.actorId, seed.payerId);
  await sizeComposePane(pane, 326);
  await editCounts(pane, info);
  await pane.getByRole("button", { name: "Review transaction" }).click();
  const review = transactionReview(pane);
  await expect(review.locator("[data-roll-formula]")).toHaveText(["1d1 + 1", "1d1 + 1"]);
  await review.getByRole("button", { name: "Send to 1 recipient" }).click();
  const invoice = incoming(payer);
  await expect(invoice.locator("[data-charge-ratio]")).toHaveText("2/5");
  await expect(invoice.locator(".invoices-reward-indicator strong")).toHaveText("+2");
  await invoice.getByRole("button", { name: "Pay full balance" }).click();
  await expect(invoice).toBeHidden();
  // Payment consumes the first stack. The reward joins the three remaining vouchers.
  const vouchers = { [second]: 5 };
  await expect
    .poll(() => exchangeResult(gm, seed.actorId))
    .toEqual({ statuses: ["paid"], vouchers });
});

function exchangeResult(gm, actorId) {
  return gm.evaluate(async (id) => {
    const invoices = await game.modules.get("adventurers-ledger").api.listInvoices();
    const items = game.actors.get(id).items.filter((item) => item.name === "Guild Voucher");
    return {
      statuses: invoices.map((invoice) => invoice.status),
      vouchers: Object.fromEntries(items.map((item) => [item.id, item.system.quantity])),
    };
  }, actorId);
}

async function customItems(editor, info, host) {
  for (const field of ["price", "rewards"])
    await editor.locator("[data-variation-mode=" + field + "]").selectOption("custom");
  const price = editor.locator("[data-catalog-prices] [data-item-quantity]");
  const reward = editor.locator("[data-rewards] [data-item-quantity]");
  await expect(price).toHaveValue("@parcels");
  await expect(reward).toHaveValue("@cost");
  await reward.fill("@co");
  await reward.press("ArrowDown");
  await expect(editor.locator("[data-rewards] [data-option=cost]")).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await reward.press("Enter");
  await price.fill("@pa");
  await editor.locator("[data-catalog-prices] [data-option=parcels]").click();
  await editor
    .locator(".invoices-service-columns")
    .screenshot({ path: info.outputPath(host + ".png") });
  await editor.locator("[data-variation-apply]").click();
}

test("Service variations and Place overrides retain both dropped item references", async ({
  world,
}, info) => {
  const { gm } = world;
  const seed = await seedActor(gm);
  const { source } = await seedDndItems(gm, seed.actorId);
  const ledger = await openCatalog(gm);
  await addNamedEntry(ledger, "Service", "Exchange", (form) => configureItems(form, source, info));
  await ledger.locator("[data-service-edit]").click();
  const edit = ledger.getByRole("form", { name: "Edit Service" });
  await edit.getByRole("button", { name: "Add variation", exact: true }).click();
  const editor = ledger.locator(".invoices-variation-editor:visible");
  await editor.getByLabel("Name", { exact: true }).fill("Express");
  await customItems(editor, info, "variation");
  await saveEntry(edit);
  await ledger.getByRole("button", { name: "Places", exact: true }).click();
  await ledger.getByRole("button", { name: "New Place", exact: true }).click();
  const place = ledger.getByRole("form", { name: /^(New|Edit) Place$/ });
  await place.getByLabel("Name", { exact: true }).fill("Guild hall");
  await selectPlaceService(place, "Exchange");
  await place.locator("[data-place-disclosure]").click();
  await place.getByRole("button", { name: "Edit Express" }).click();
  await place.page().locator(".invoices-draft-dialog [value=save]").click();
  await customItems(editor, info, "place");
  await saveEntry(place);
  await reopenPlace(ledger, editor);
});

async function reopenPlace(ledger, editor) {
  await ledger.getByRole("button", { name: /^Guild hall/ }).click();
  await ledger.getByRole("button", { name: "Edit Guild hall" }).click();
  await ledger.locator("[data-place-disclosure]").click();
  await ledger.getByRole("button", { name: "Edit Express" }).click();
  await expect(editor.locator("[data-catalog-prices] [data-item-quantity]")).toHaveValue(
    "@parcels",
  );
  await expect(editor.locator("[data-rewards] [data-item-quantity]")).toHaveValue("@cost");
}
