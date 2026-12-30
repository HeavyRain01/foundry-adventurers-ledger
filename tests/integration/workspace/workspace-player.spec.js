import { dropCatalogDocument } from "../helpers/catalog.js";
import { sendAndOpen, transactionReview } from "../helpers/review.js";
import { chooseRecipient } from "../helpers/recipients.js";
import { addServiceCurrency, addNamedEntry, seedJournal, selectEntry } from "../helpers/catalog.js";
import {
  historyRecord,
  reopenInstallment,
  incoming,
  issue,
  seedActor,
} from "../helpers/invoice.js";
import {
  captureManagerUI,
  closeLedger,
  openManager,
  splitPlayerReports,
} from "../helpers/manager.js";
import { dndBalances, paySelected, seedDndItems } from "../helpers/payment.js";
import { expect, test } from "../helpers/world.js";

const SERVICE = "Party feast";

async function formattedDescription(editor, gm, privateId) {
  const content = editor.locator("[data-invoice-description] [contenteditable=true]");
  await content.click();
  await content.press("ControlOrMeta+b");
  await gm.keyboard.insertText("Feast at the hall");
  await content.press("ControlOrMeta+b");
  await gm.keyboard.insertText(` · @UUID[JournalEntry.${privateId}]{Private menu}`);
  await expect(content.locator("strong")).toHaveText("Feast at the hall");
}

async function catalogSetup(gm, manager, privateId) {
  await manager.getByRole("button", { name: "Categories", exact: true }).click();
  await addNamedEntry(manager, "Category", "Meals");
  await manager.getByRole("button", { name: "Services", exact: true }).click();
  await addNamedEntry(manager, "Service", SERVICE, async (editor) => {
    await formattedDescription(editor, gm, privateId);
    await selectEntry(editor, "Category", "Meals");
    await addServiceCurrency(editor, "gp", "8");
  });
}

async function sendCatalogTransaction(gm, manager, actorId, info) {
  await manager.getByRole("button", { name: "Start transaction", exact: true }).click();
  const quote = gm.locator('[data-manager-panel="compose"]');
  await chooseRecipient(quote, actorId);
  await dropCatalogDocument(
    quote.locator("[data-catalog-prices] [data-term-drop]"),
    await gm.evaluate(() => game.items.getName("Guild Voucher").uuid),
  );
  await dropCatalogDocument(
    quote.locator("[data-rewards] [data-term-drop]"),
    await gm.evaluate(() => game.items.getName("Feast Token").uuid),
  );
  await expect(quote.locator("[data-reward-label]")).toHaveText("Feast Token");
  await quote.getByRole("button", { name: "Review transaction" }).click();
  const review = transactionReview(quote);
  await expect(review.locator("[data-charge-ratio]")).toHaveText(["8/20", "1/5"]);
  await expect(review.locator(".invoices-reward-indicator")).toContainText(["Feast Token"]);
  await captureManagerUI(gm, info, "transaction-review-charges-and-grants");
  await sendAndOpen(transactionReview(quote), "Send to 1 recipient");
  await expect(quote).toBeHidden();
}

async function reopenDescription(manager) {
  await manager.getByRole("button", { name: /^Party feast \(/ }).click();
  await manager.getByRole("button", { name: `Edit ${SERVICE}`, exact: true }).click();
  const editor = manager.locator("[data-invoice-description] [contenteditable=true]");
  await expect(editor.locator("strong")).toHaveText("Feast at the hall");
  await editor.fill("Revised menu for future transactions");
  await manager.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(
    manager
      .locator("[data-description-preview]")
      .getByText("Revised menu for future transactions", { exact: true }),
  ).toBeVisible();
}

async function removeIssuedCategory(gm) {
  await gm.reload();
  await gm.waitForFunction(() => game.ready && canvas.ready);
  const ledger = await openManager(gm);
  await ledger.getByRole("button", { name: "Categories", exact: true }).click();
  const card = ledger.locator("[data-category-card]").filter({ hasText: "Meals" });
  await expect(card.getByText("1 service")).toBeVisible();
  await card.getByRole("button", { name: "Delete Meals" }).click();
  const dialog = gm.getByRole("dialog", { name: "Delete Meals?" });
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(card.getByText("1 service")).toBeVisible();
  await card.getByRole("button", { name: "Delete Meals" }).click();
  await dialog.getByRole("button", { name: "Delete Category" }).click();
  await expect(card).toHaveCount(0);
  await ledger.getByRole("button", { name: "Services", exact: true }).click();
  const service = ledger.locator("[data-service-card]").filter({ hasText: SERVICE });
  await expect(service).toBeVisible();
  await expect(service.locator(".invoices-category-label strong")).toHaveCount(0);
}

async function reviewAndPay(payer, actorId, info) {
  const popup = incoming(payer);
  await expect(popup.locator(".invoices-rich-description strong")).toHaveText("Feast at the hall");
  await expect(popup.getByRole("button", { name: "Private menu" })).toHaveCount(0);
  await captureManagerUI(payer, info, "incoming-formatted-invoice");
  await paySelected(popup, [[/ · Gold$/, 3]]);
  await expect.poll(() => dndBalances(payer, actorId)).toMatchObject({ gp: 17 });
  const record = await historyRecord(payer, SERVICE);
  await expect(record.getByText("Outstanding", { exact: true }).locator("+ dd")).toContainText(
    /5 gp.*1 Guild Voucher/s,
  );
  await reopenInstallment(payer);
  await expect(
    popup.getByText("Remaining balance", { exact: true }).locator("..").locator("dd"),
  ).toHaveText("5 gp, 1 Guild Voucher");
  await popup.getByRole("button", { name: "Pay full balance" }).click();
  await expect(popup).toBeHidden();
}

async function personalStatistics(payer, info) {
  const ledger = await openManager(payer);
  await splitPlayerReports(ledger);
  const statistics = ledger.locator('[data-manager-panel="statistics"]');
  await expect(ledger.getByRole("heading", { name: "My history" })).toBeVisible();
  await expect(statistics.locator(".invoices-tender-totals")).toContainText("8 Gold");
  await expect(statistics.locator(".invoices-category-share")).toContainText("100%");
  await expect(
    statistics.getByLabel("Group by", { exact: true }).locator('option[value="actor"]'),
  ).toHaveCount(0);
  await statistics.locator("[data-tender-toggle]").click();
  await statistics.getByRole("button", { name: "Guild Voucher", exact: true }).click();
  await expect(statistics.locator(".invoices-payment-breakdown li strong")).toHaveText("1");
  await captureManagerUI(payer, info, "player-statistics-by-category");
  await expect(ledger.getByText("Another player's charge")).toHaveCount(0);
  await checkNarrowLedger(payer, ledger, info);
}

async function checkNarrowLedger(payer, ledger, info) {
  await payer.setViewportSize({ width: 760, height: 760 });
  const history = ledger.locator('[data-manager-panel="history"]:visible');
  const statistics = ledger.locator('[data-manager-panel="statistics"]');
  await expect(statistics).toBeVisible();
  await ledger.locator('[data-pane-narrow="0"]').click();
  await expect(history).toBeVisible();
  await expect(statistics).toBeHidden();
  const chooseStatistics = ledger.locator('[data-pane-narrow="1"]');
  await chooseStatistics.focus();
  await chooseStatistics.press("Enter");
  await expect(chooseStatistics).toHaveAttribute("aria-pressed", "true");
  await expect(history).toBeHidden();
  await expect(statistics.locator("li").filter({ hasText: "Meals" })).toHaveCount(2);
  await captureManagerUI(payer, info, "player-ledger-narrow");
}

async function checkBystander(bystander) {
  const ledger = await openManager(bystander);
  const pending = ledger.locator('[data-manager-panel="pending"]:visible');
  await expect(
    pending.getByRole("heading", { name: "Another player's charge", exact: true }),
  ).toBeVisible();
  await expect(ledger.getByText("Feast at the hall", { exact: true })).toHaveCount(0);
  await splitPlayerReports(ledger);
  await expect(ledger.getByRole("heading", { name: "My statistics" })).toBeVisible();
  await bystander.setViewportSize({ width: 760, height: 760 });
  await ledger.locator('[data-pane-narrow="0"]').click();
  await expect(ledger.getByRole("heading", { name: "My statistics" })).toBeHidden();
  await ledger.getByRole("combobox", { name: "Status" }).selectOption("paid");
  await expect(ledger.getByText("No matching records")).toBeVisible();
  await closeLedger(bystander);
}

test("INV-U03 rich issued terms, distinct item pickers, payment and player reporting", async ({
  world,
}, info) => {
  const { gm, open } = world;
  test.setTimeout(90_000);
  const seed = await seedActor(gm, { shared: true });
  await seedDndItems(gm, seed.actorId);
  const privateId = await seedJournal(gm);
  await gm.evaluate(() => foundry.documents.Item.create({ name: "Feast Token", type: "loot" }));
  const payer = await open("Payer");
  const bystander = await open("Bystander");
  await issue(
    gm,
    { ...seed, shared: true, payerId: seed.bystanderId },
    "Another player's charge",
    2,
  );
  const manager = await openManager(gm);
  await catalogSetup(gm, manager, privateId);
  await sendCatalogTransaction(gm, manager, seed.actorId, info);
  await reopenDescription(manager);
  await removeIssuedCategory(gm);
  await reviewAndPay(payer, seed.actorId, info);
  await expect.poll(() => dndBalances(gm, seed.actorId)).toMatchObject({ gp: 12, vouchers: 4 });
  await personalStatistics(payer, info);
  await checkBystander(bystander);
  await captureManagerUI(payer, info, "final-ui");
});
