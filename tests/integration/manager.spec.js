import { selectPlaceService } from "./helpers/place-switch.js";
import { setCustomDescription } from "./helpers/quote-description.js";
import { transactionReview, expectCharge } from "./helpers/review.js";
import { chooseRecipient, expectComposerToFillPane } from "./helpers/recipients.js";
import {
  addServiceCurrency,
  addNamedEntry,
  selectEntry,
  serviceDescription,
} from "./helpers/catalog.js";
import { history, issue, saved, seedActor } from "./helpers/invoice.js";
import {
  captureManagerUI,
  closeLedger,
  ledgerDialog,
  openManager,
  verifyManagerDisabled,
  verifyManagerKeyboard,
} from "./helpers/manager.js";
import { dndBalances, dropPriceItem, invoicePopup, seedDndItems } from "./helpers/payment.js";
import { expect, test } from "./helpers/world.js";

async function sendMixed(gm, manager, actorId, source, info) {
  const description = manager.locator("[data-description-saved]");
  await chooseRecipient(manager, actorId);
  await manager.locator("[name=title]").fill("Guild dinner");
  await setCustomDescription(manager, "Guild dinner");
  await manager.locator("[data-catalog-prices] [data-currency-amount]").first().fill("5");
  await dropPriceItem(manager, source);
  await expect(manager.getByText("Guild Voucher", { exact: true })).toBeVisible();
  await manager.getByLabel("Quantity for Guild Voucher").fill("2");
  const collapse = manager.getByRole("button", { name: "Minimize Ledger" });
  await collapse.focus();
  await gm.keyboard.press("Enter");
  await expect(manager).toHaveClass(/\bminimized\b/);
  await expect(description).toBeHidden();
  await gm.keyboard.press("Enter");
  await expect(description).toBeVisible();
  await expect(description).toHaveText("Guild dinner");
  await expect(manager.locator("[data-catalog-prices] [data-currency-amount]").first()).toHaveValue(
    "5",
  );
  await expect(manager.getByLabel("Quantity for Guild Voucher")).toHaveValue("2");
  await captureManagerUI(gm, info, "manager-composer-restored");
  await manager.getByRole("button", { name: "Review transaction" }).click();
  await transactionReview(manager).getByRole("button", { name: "Send to 1 recipient" }).click();
  await expect(description).toHaveText("--no description--");
}

async function checkManagerHistory(manager, seed, info, gm) {
  await manager.getByRole("button", { name: "History", exact: true }).click();
  await expect(manager.getByText("Guild dinner", { exact: true })).toBeVisible();
  await manager
    .getByRole("combobox", { name: "Recipient", exact: true })
    .selectOption(seed.actorId);
  await expect(manager.getByText("Private courier", { exact: true })).toBeHidden();
  await manager.getByRole("combobox", { name: "Recipient", exact: true }).selectOption("");
  await manager.getByRole("combobox", { name: "User", exact: true }).selectOption(seed.payerId);
  await expect(manager.getByText("Cancelled booking", { exact: true })).toBeVisible();
  await expect(manager.getByText("Private courier", { exact: true })).toBeHidden();
  await manager.getByRole("combobox", { name: "Status", exact: true }).selectOption("denied");
  await expect(manager.getByText("Guild dinner", { exact: true })).toBeHidden();
  await captureManagerUI(gm, info, "manager-filtered-history");
  await manager.getByRole("combobox", { name: "User", exact: true }).selectOption(seed.bystanderId);
  await expect(manager.getByText("No matching records")).toBeVisible();
}

async function checkStatistics(manager, gm, info) {
  await manager.getByRole("button", { name: "Statistics" }).click();
  const stats = manager.locator("[data-manager-panel=statistics]");
  await expect(stats.locator(".invoices-tender-totals")).toContainText("5 Gold");
  await expect(stats.locator(".invoices-tender-totals")).toContainText("2 Guild Voucher");
  await stats.getByLabel("Group by", { exact: true }).selectOption("user");
  await expect(stats.locator(".invoices-payment-breakdown")).toContainText("Payer");
  await captureManagerUI(gm, info, "manager-statistics");
}

async function issueOtherInvoices(gm, payer, seed) {
  const second = await seedActor(gm);
  const third = await seedActor(gm, { shared: true });
  await issue(gm, second, "Cancelled booking", 9);
  await invoicePopup(payer, "Cancelled booking")
    .getByLabel("Comment (optional unless declining)")
    .fill("Returning tomorrow.");
  await invoicePopup(payer, "Cancelled booking").getByRole("button", { name: "Decline" }).click();
  await expect
    .poll(() => saved(gm, second.actorId, "Cancelled booking"))
    .toMatchObject({ status: "denied" });
  await issue(gm, { ...third, shared: true, payerId: seed.bystanderId }, "Private courier", 11);
}

async function checkPlayerHistory(payer, actorId, info) {
  await payer.reload();
  await payer.waitForFunction(() => game.ready);
  const playerSetup = payer.getByRole("heading", { name: "User Configuration: Payer" });
  if (await playerSetup.isVisible())
    await playerSetup.locator("..").getByRole("button", { name: "Close Window" }).click();
  const playerHistory = await history(payer);
  await expect(playerHistory.getByText("Cancelled booking", { exact: true })).toBeVisible();
  await playerHistory
    .getByRole("combobox", { name: "Recipient", exact: true })
    .selectOption(actorId);
  await expect(playerHistory.getByText("Guild dinner", { exact: true })).toBeVisible();
  await expect(playerHistory.getByText("Cancelled booking", { exact: true })).toBeHidden();
  await expect(playerHistory.getByText("Private courier", { exact: true })).toHaveCount(0);
  await expect(playerHistory.getByRole("combobox", { name: "User", exact: true })).toHaveCount(0);
  const destinations = ledgerDialog(payer).getByRole("navigation", { name: "Pane 1 destination" });
  await expect(destinations.getByRole("button")).toHaveCount(3);
  for (const name of ["Pending", "My history", "My statistics"])
    await expect(destinations.getByRole("button", { name, exact: true })).toBeVisible();
  await expect(ledgerDialog(payer).locator("[data-manager-command]")).toHaveCount(0);
  await captureManagerUI(payer, info, "player-actor-history");
}

async function smallViewport(page) {
  await page.setViewportSize({ width: 700, height: 640 });
  const notice = page
    .locator("#notifications li")
    .filter({ hasText: "requires a screen resolution" });
  if (await notice.isVisible()) await notice.click();
}

test("INV-M01 a manager draft survives minimization and outcomes drive history and statistics", async ({
  world,
}, info) => {
  const { gm, open } = world;
  const payer = await open("Payer");
  const seed = await seedActor(gm);
  const { source } = await seedDndItems(gm, seed.actorId);
  await smallViewport(gm);
  const manager = await openManager(gm);
  await sendMixed(gm, manager, seed.actorId, source, info);
  const popup = invoicePopup(payer, "Guild dinner");
  await expect(popup).toBeVisible();
  await captureManagerUI(payer, info, "manager-issued-player-popup");
  await popup.getByRole("button", { name: "Pay full balance" }).click();
  await expect
    .poll(() => saved(gm, seed.actorId, "Guild dinner"))
    .toMatchObject({ status: "paid", balance: 15 });
  await expect.poll(() => dndBalances(gm, seed.actorId)).toMatchObject({ vouchers: 3 });
  await closeLedger(gm);
  await gm.setViewportSize({ width: 1440, height: 1000 });
  await issueOtherInvoices(gm, payer, seed);
  await openManager(gm);
  await checkManagerHistory(manager, seed, info, gm);
  await checkStatistics(manager, gm, info);
  await checkPlayerHistory(payer, seed.actorId, info);
  await captureManagerUI(gm, info, "final-ui");
});

async function configureDinner(manager) {
  await manager.getByRole("button", { name: "Currencies", exact: true }).click();
  const editor = manager.locator('[data-manager-panel="currencies"]');
  await expect(editor).toBeVisible();
  await manager.getByRole("button", { name: "Services", exact: true }).click();
  await addNamedEntry(manager, "Service", "Dinner", async (editor) => {
    await serviceDescription(editor).fill("Dinner at the observatory");
    await addServiceCurrency(editor, "gp", "4");
  });
  await manager.getByRole("button", { name: "Places", exact: true }).click();
  await addNamedEntry(manager, "Place", "Observatory", async (editor) => {
    await selectPlaceService(editor, "Dinner");
    await editor.getByRole("button", { name: "Edit Dinner" }).click();
    await editor.page().locator(".invoices-draft-dialog [value=save]").click();
    const override = editor.locator(".invoices-variation-editor");
    await override.getByRole("combobox", { name: "Price", exact: true }).selectOption("custom");
    await addServiceCurrency(override, "gp", "6");
    await override.getByRole("button", { name: "Save changes" }).click();
  });
}

test("INV-M02 currencies, catalog, and places lead to an inline reusable quote", async ({
  world,
}, info) => {
  const { gm } = world;
  const { actorId } = await seedActor(gm);
  const manager = await openManager(gm);
  await verifyManagerKeyboard(manager);
  await manager.getByRole("button", { name: "Statistics" }).click();
  await expect(manager.getByRole("heading", { name: "No confirmed payments" })).toBeVisible();
  await configureDinner(manager);
  await manager.getByRole("button", { name: "Compose", exact: true }).click();
  await manager.getByRole("radio", { name: "Service quote", exact: true }).check();
  await expectComposerToFillPane(manager.locator("[data-service-composer]"));
  await chooseRecipient(manager, actorId);
  await selectEntry(manager, "Service", /^Dinner /);
  await selectEntry(manager, "Place", /^Observatory /);
  await manager.getByRole("button", { name: "Review transaction" }).click();
  await expectCharge(manager, 6);
  await captureManagerUI(gm, info, "manager-service-quote");
  await transactionReview(manager).getByRole("button", { name: "Send to 1 recipient" }).click();
  await expect
    .poll(() => saved(gm, actorId, "Dinner at the observatory"))
    .toMatchObject({ status: "pending" });
  await manager.getByRole("button", { name: "History", exact: true }).click();
  const record = manager.locator(".invoices-history-record-card").filter({ hasText: "Dinner" });
  await expect(record.getByRole("button", { name: "Observatory", exact: true })).toBeVisible();
  await captureManagerUI(gm, info, "final-ui");
  await verifyManagerDisabled(gm);
});
