import { seedLegacyList } from "./helpers/legacy-list.js";
import { dropCatalogDocument } from "./helpers/catalog.js";
import { sizeComposePane } from "./helpers/compose-pane.js";
import { boardExample } from "./helpers/review-fixture.js";
import { seedServices } from "./helpers/service-list.js";
import { dropPriceItem } from "./helpers/payment.js";
import { seedActor, setCustomDescription } from "./helpers/invoice.js";
import { chooseRecipient } from "./helpers/recipients.js";
import { expect, test } from "./helpers/world.js";

async function manageLists(host, info) {
  await host.getByRole("button", { name: "Save recipient list…" }).click();
  await host.getByLabel("List name").fill("Friday party");
  await host.getByRole("button", { name: "Save list", exact: true }).click();
  await expect(host.locator("[data-saved-list] option:checked")).toHaveText("Friday party");
  const saved = await seedLegacyList(host);
  await host.getByRole("button", { name: "Edit recipient list" }).click();
  await expect(host.locator("[data-list-editor] .invoices-revision-history")).toHaveCount(0);
  if (info) await captureBlock(host.locator("[data-list-editor]"), info, "edit-saved-list");
  await host.getByLabel("List name").fill("Couriers");
  await host.getByRole("button", { name: "Save changes" }).click();
  await expect(host.locator("[data-saved-list] option:checked")).toHaveText("Couriers");
  expect(await saved()).not.toHaveProperty("versions");
  await host.getByRole("radio", { name: "Service quote", exact: true }).check();
  await host.getByRole("radio", { name: "Custom quote", exact: true }).check();
  await host.locator("[data-recipient-pair]").first().uncheck();
  await host.locator("[data-saved-list]").selectOption("");
  await host.locator("[data-saved-list]").selectOption({ label: "Couriers" });
  await expect(host.locator("[data-recipient-total]")).toContainText("2 selected");
}

test("unified Send now saves, merges and edits recipients and issues one invoice per pair", async ({
  world,
}, info) => {
  const { gm } = world;
  const { actorId, payerId, bystanderId } = await seedActor(gm, { shared: true });
  await gm.evaluate(async () => {
    await game.modules.get("adventurers-ledger").api.openComposer();
  });
  const host = gm.locator("[data-transaction]:visible");
  await chooseRecipient(host, actorId, payerId);
  await chooseRecipient(host, actorId, bystanderId);
  await manageLists(host, info);
  await host.locator("[data-catalog-prices] [data-currency-amount]").first().fill("2");
  await host.locator("[data-rewards] [data-currency-amount]").first().fill("1");
  await info.attach("composer-594", { body: await host.screenshot(), contentType: "image/png" });
  await requireTransactionName(host);
  await reviewAndSend(host, gm);
  await expect(host.locator("[data-recipient-total]")).toContainText("0 selected");
  await expect
    .poll(() =>
      gm.evaluate(
        async () =>
          (await game.modules.get("adventurers-ledger").api.listInvoices()).filter(
            (row) => row.snapshot.description === "" && row.snapshot.title === "Guild dues",
          ).length,
      ),
    )
    .toBe(2);
});

async function reviewAndSend(host, gm) {
  await host.getByRole("button", { name: "Review transaction" }).click();
  const review = gm.getByRole("dialog", { name: "Review transaction" });
  await review.getByRole("radio").last().check();
  await expect(review.locator("[data-response-comment]")).toHaveCount(0);
  await review.getByRole("button", { name: "Back to edit" }).click();
  await expect(host.getByRole("button", { name: "Review transaction" })).toBeFocused();
  await host.getByRole("button", { name: "Review transaction" }).click();
  await review.getByRole("button", { name: "Send to 2 recipients" }).click();
}

async function openStandalone(gm) {
  await gm.evaluate(async () => {
    await game.modules.get("adventurers-ledger").api.openComposer();
  });
  return gm.locator("[data-transaction]:visible");
}

test("saved recipients report lost ownership and confirm deletion without changing selected pairs", async ({
  world,
}, info) => {
  const { gm } = world;
  const { actorId, payerId, bystanderId } = await seedActor(gm, { shared: true });
  let host = await openStandalone(gm);
  await chooseRecipient(host, actorId, payerId);
  await chooseRecipient(host, actorId, bystanderId);
  await manageLists(host);
  await gm
    .locator("#adventurers-ledger-manager")
    .getByRole("button", { name: "Close Window" })
    .click();
  await gm.evaluate(
    async ({ actorId, bystanderId }) => {
      await game.actors.get(actorId).update({ ["ownership." + bystanderId]: 0 });
    },
    { actorId, bystanderId },
  );
  host = await openStandalone(gm);
  await host.getByLabel("Recipients lists", { exact: true }).selectOption({ label: "Couriers" });
  await expect(host.locator("[data-list-feedback]")).toContainText("Bystander / Cora");
  await expect(host.locator("[data-recipient-total]")).toContainText("1 selected");
  await captureBlock(host.locator("[data-list-feedback]"), info, "unavailable-members");
  await verifyDeletion(gm, host);
});

async function verifyDeletion(gm, host) {
  await host.getByRole("button", { name: "Delete recipient list" }).click();
  const confirmation = gm.getByRole("dialog", { name: "Delete recipient list?" });
  await expect(confirmation.getByRole("heading", { name: "Couriers" })).toBeVisible();
  await confirmation.getByRole("button", { name: "Cancel" }).click();
  await expect(host.locator("[data-saved-list] option:checked")).toHaveText("Couriers");
  await host.getByRole("button", { name: "Delete recipient list" }).click();
  await confirmation.getByRole("button", { name: "Delete list", exact: true }).click();
  await expect(host.locator("[data-saved-list] option")).toHaveCount(1);
  await expect(host.locator("[data-recipient-total]")).toContainText("1 selected");
}

test("594 px composer presents the populated Choose recipients board", async ({ world }, info) => {
  const { gm } = world;
  await gm.setViewportSize({ width: 1440, height: 1120 });
  const example = await boardExample(gm);
  await seedServices(gm, example.pairs[0][0]);
  const host = await openStandalone(gm);
  for (const [actorId, userId] of example.pairs) await chooseRecipient(host, actorId, userId);
  await setCustomDescription(host, "Guild courier delivery");
  await host.locator("[data-catalog-prices] [data-currency-amount]").first().fill("2");
  await dropPriceItem(host, example.seal);
  await host.locator("[data-rewards] [data-currency-amount]").first().fill("2");
  await dropCatalogDocument(host.locator("[data-rewards] [data-term-drop]"), example.receipt);
  await expect(host.locator("[data-reward-label]")).toHaveText("Sealed Receipt");
  await expect(gm.locator("#adventurers-ledger-item-picker")).toHaveCount(0);
  await captureComposer(gm, info, "choose-recipients-594");
  await compareTermLayouts(gm, info, example);
  await host.getByRole("radio", { name: "Service quote", exact: true }).check();
  await expect(host.locator("[data-quote-field=serviceId]")).toBeVisible();
  await expect(host.locator("[data-recipient-total]")).toContainText("3 selected");
  await expect(host.getByRole("button", { name: "Review transaction" })).toBeDisabled();
  await captureComposer(gm, info, "choose-service-594");
});

async function compareTermLayouts(gm, info, example) {
  const app = gm.locator('[data-manager-panel="compose"]');
  const terms = app.locator(".invoices-transaction-terms");
  await dropPriceItem(app, example.receipt);
  await terms.locator("[data-catalog-prices]").getByLabel("Quantity for Sealed Receipt").fill("3");
  await dropCatalogDocument(app.locator("[data-rewards] [data-term-drop]"), example.seal);
  await terms.locator("[data-rewards]").getByLabel("Quantity for Courier Seal").fill("2");
  for (const width of [1100, 322, 594]) {
    await sizeComposePane(app, width);
    const price = await terms.locator("[data-catalog-prices]").boundingBox();
    const reward = await terms.locator("[data-rewards]").boundingBox();
    if (width === 1100) expect(price.y).toBeCloseTo(reward.y, 0);
    else expect(reward.y).toBeGreaterThan(price.y);
    if (width !== 594) await captureBlock(terms, info, "transaction-terms-" + width);
  }
  await terms
    .locator("[data-rewards]")
    .getByRole("button", { name: "Remove Courier Seal" })
    .click();
  await expect(terms.locator("[data-catalog-prices] .invoices-transaction-item")).toHaveCount(2);
  await expect(terms.locator("[data-rewards] .invoices-transaction-item")).toHaveCount(1);
}

async function captureComposer(gm, info, name) {
  const app = gm.locator('[data-manager-panel="compose"]');
  await sizeComposePane(app, 594);
  expect((await app.boundingBox()).width).toBeCloseTo(594, 0);
  const path = info.outputPath(name + ".png");
  await app.screenshot({ path, animations: "disabled" });
  await info.attach(name, { path, contentType: "image/png" });
}

async function captureBlock(block, info, name) {
  const path = info.outputPath(name + ".png");
  await block.screenshot({ path, animations: "disabled" });
  await info.attach(name, { path, contentType: "image/png" });
}
test("GM saves a recipient list inline in the header", async ({ world }, info) => {
  const gm = world.gm;
  const { actorId, payerId } = await seedActor(gm);
  const host = await openStandalone(gm);
  await chooseRecipient(host, actorId, payerId);
  const toolbar = host.locator(".invoices-recipient-toolbar");
  const create = toolbar.getByRole("button", { name: "Save recipient list…" });
  const name = toolbar.getByLabel("List name");
  await create.click();
  await expect(name).toBeFocused();
  await expect(toolbar.locator("[data-saved-list]")).toBeHidden();
  await name.press("Escape");
  await expect(create).toBeFocused();
  await create.click();
  await name.fill("Inn guests");
  for (const width of [1440, 322]) {
    await sizeComposePane(host, width);
    await captureBlock(toolbar.locator("fieldset").last(), info, "inline-save-" + width);
  }
  await name.press("Enter");
  await expect(toolbar.locator("[data-saved-list] option:checked")).toHaveText("Inn guests");
  await expect(name).toBeHidden();
  await expect(toolbar.locator("[data-recipient-total]")).toContainText("1 selected");
});

async function requireTransactionName(host) {
  const name = host.getByLabel("Transaction name (required)");
  await host.getByRole("button", { name: "Review transaction" }).click();
  await expect(name).toBeFocused();
  await name.fill("   ");
  expect(await name.evaluate((input) => input.validity.patternMismatch)).toBe(true);
  await name.fill("Guild dues");
}
