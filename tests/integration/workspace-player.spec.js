import { addNamedEntry, seedJournal, selectEntry } from "./helpers/catalog.js";
import { history, incoming, issue, openSettings, seedActor } from "./helpers/invoice.js";
import { captureManagerUI, openManager } from "./helpers/manager.js";
import { dndBalances, paySelected, seedDndItems } from "./helpers/payment.js";
import { expect, test } from "./helpers/world.js";

const SERVICE = "Party feast";

async function formattedDescription(editor, gm, privateId) {
  await editor.getByRole("button", { name: "Format description" }).click();
  const content = editor.locator("[data-invoice-description] [contenteditable=true]");
  await content.click();
  await content.press("Control+b");
  await gm.keyboard.insertText("Feast at the hall");
  await content.press("Control+b");
  await gm.keyboard.insertText(` · @UUID[JournalEntry.${privateId}]{Private menu}`);
  await expect(content.locator("strong")).toHaveText("Feast at the hall");
}

async function catalogSetup(gm, manager, privateId) {
  await manager.getByRole("button", { name: "Categories", exact: true }).click();
  await addNamedEntry(manager, "Category", "Meals");
  await manager.getByRole("button", { name: "Catalog", exact: true }).click();
  await addNamedEntry(manager, "Service", SERVICE, async (editor) => {
    await formattedDescription(editor, gm, privateId);
    await selectEntry(editor, "Category", /^Meals /);
    await editor.getByLabel("gp", { exact: true }).fill("8");
  });
}

async function pickItem(gm, parent, title, label) {
  await parent.getByRole("button", { name: title }).click();
  const picker = gm.getByRole("dialog", { name: title });
  await picker.getByLabel("World item").selectOption({ label });
  await picker.getByRole("button", { name: "Choose item", exact: true }).click();
  await expect(picker).toBeHidden();
}

async function sendCatalogTransaction(gm, manager, actorId, info) {
  await manager.getByRole("button", { name: "Start transaction", exact: true }).click();
  const quote = gm.getByRole("dialog", { name: "New transaction" });
  await quote.getByLabel("Actor", { exact: true }).selectOption(actorId);
  await quote.getByLabel("Recipient", { exact: true }).selectOption({ label: "Payer" });
  await pickItem(gm, quote, "Choose item to charge", "Guild Voucher");
  await quote.getByText("Rewards", { exact: true }).click();
  await pickItem(gm, quote, "Choose item to grant", "Feast Token");
  await quote.getByRole("button", { name: "Preview quote" }).click();
  await expect(quote.getByText("Cora is being charged 8 gp, 1 Guild Voucher.")).toBeVisible();
  await expect(
    quote.getByText("Cora receives 1 Feast Token when all charges are paid."),
  ).toBeVisible();
  await expect(quote.getByRole("button", { name: "Private menu", exact: true })).toBeVisible();
  await captureManagerUI(gm, info, "transaction-review-charges-and-grants");
  await quote.getByRole("button", { name: "Send", exact: true }).click();
  await expect(quote).toBeHidden();
}

async function reopenDescription(manager) {
  await manager.getByRole("button", { name: /^Party feast \(/ }).click();
  await manager.getByRole("button", { name: "Edit details" }).click();
  const editor = manager.locator("[data-invoice-description] [contenteditable=true]");
  await expect(editor.locator("strong")).toHaveText("Feast at the hall");
  await editor.fill("Revised menu for future transactions");
  await manager.getByRole("button", { name: "Save", exact: true }).click();
  await expect(manager.getByText("Revised menu for future transactions")).toBeVisible();
}

async function reviewAndPay(payer, info) {
  const popup = incoming(payer);
  await expect(popup.locator("strong")).toHaveText("Feast at the hall");
  await expect(popup.getByRole("button", { name: "Private menu" })).toHaveCount(0);
  await captureManagerUI(payer, info, "incoming-formatted-invoice");
  await paySelected(popup, [["gp (8 remaining)", 3]]);
  const personalHistory = await history(payer);
  const record = personalHistory.locator("article").filter({ hasText: "Feast at the hall" });
  await expect(record.getByText("Remaining charges: 5 gp, 1 Guild Voucher")).toBeVisible();
  await record.getByRole("button", { name: "Review transaction", exact: true }).click();
  await expect(popup.locator(".invoices-balance dd")).toHaveText("5 gp, 1 Guild Voucher");
  await popup.getByRole("button", { name: "Pay full balance" }).click();
  await expect(popup).toBeHidden();
  await personalHistory.getByRole("button", { name: "Close Window" }).click();
}

async function personalStatistics(payer, info) {
  await openSettings(payer);
  await payer.getByRole("button", { name: "My statistics" }).click();
  const statistics = payer.getByRole("dialog", { name: "My statistics" });
  await expect(
    statistics.getByText("Issued", { exact: true }).locator("..").locator("dd"),
  ).toHaveText("1");
  const chart = statistics.locator(".invoices-category-chart");
  await expect(chart.getByText("Meals", { exact: true })).toHaveCount(2);
  await expect(chart.getByText("8", { exact: true })).toBeVisible();
  await expect(chart.getByText("1", { exact: true })).toBeVisible();
  await captureManagerUI(payer, info, "player-statistics-by-category");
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
  await reviewAndPay(payer, info);
  await expect.poll(() => dndBalances(gm, seed.actorId)).toMatchObject({ gp: 12, vouchers: 4 });
  await personalStatistics(payer, info);
  await captureManagerUI(payer, info, "final-ui");
});
