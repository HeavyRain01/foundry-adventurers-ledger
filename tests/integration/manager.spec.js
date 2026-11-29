import { addNamedEntry, selectEntry } from "./helpers/catalog.js";
import { history, issue, saved, seedActor } from "./helpers/invoice.js";
import {
  captureManagerUI,
  openManager,
  verifyManagerDisabled,
  verifyManagerKeyboard,
} from "./helpers/manager.js";
import { dndBalances, dropPriceItem, invoicePopup, seedDndItems } from "./helpers/payment.js";
import { expect, test } from "./helpers/world.js";

async function sendMixed(gm, manager, actorId, source, info) {
  const description = manager.getByLabel("Description");
  await manager.getByRole("combobox", { name: "Actor", exact: true }).selectOption(actorId);
  await description.fill("Guild dinner");
  await manager.getByLabel("Amount").fill("5");
  await dropPriceItem(manager, source);
  await expect(manager.getByText("Guild Voucher", { exact: true })).toBeVisible();
  await manager.getByLabel("Amount").last().fill("2");
  const collapse = manager.getByRole("button", { name: "Minimize or restore Transaction Manager" });
  await collapse.focus();
  await gm.keyboard.press("Enter");
  await expect(manager).toHaveClass(/\bminimized\b/);
  await expect(description).toBeHidden();
  await gm.keyboard.press("Enter");
  await expect(description).toBeVisible();
  await expect(description).toHaveValue("Guild dinner");
  await expect(manager.getByLabel("Amount").first()).toHaveValue("5");
  await expect(manager.getByLabel("Amount").last()).toHaveValue("2");
  await captureManagerUI(gm, info, "manager-composer-restored");
  await manager.getByRole("button", { name: "Send", exact: true }).click();
  await expect(description).toHaveValue("");
}

async function checkManagerHistory(manager, seed, info, gm) {
  await manager.getByRole("button", { name: "History", exact: true }).click();
  await expect(manager.getByText("Guild dinner", { exact: true })).toBeVisible();
  await manager.getByRole("combobox", { name: "Actor", exact: true }).selectOption(seed.actorId);
  await expect(manager.getByText("Private courier", { exact: true })).toBeHidden();
  await manager.getByRole("combobox", { name: "Actor", exact: true }).selectOption("");
  await manager
    .getByRole("combobox", { name: "Recipient", exact: true })
    .selectOption(seed.payerId);
  await expect(manager.getByText("Cancelled booking", { exact: true })).toBeVisible();
  await expect(manager.getByText("Private courier", { exact: true })).toBeHidden();
  await manager.getByRole("combobox", { name: "Status", exact: true }).selectOption("denied");
  await expect(manager.getByText("Guild dinner", { exact: true })).toBeHidden();
  await captureManagerUI(gm, info, "manager-filtered-history");
  await manager
    .getByRole("combobox", { name: "Recipient", exact: true })
    .selectOption(seed.bystanderId);
  await expect(manager.getByText("No transactions match these filters.")).toBeVisible();
}

async function checkStatistics(manager, gm, info) {
  await manager.getByRole("button", { name: "Statistics" }).click();
  const stats = manager.locator("[data-manager-panel=statistics]");
  for (const [label, quantity] of [
    ["Issued", "3"],
    ["Fulfilled", "1"],
    ["Denied", "1"],
    ["Pending", "1"],
  ]) {
    await expect(stats.getByText(label, { exact: true }).locator("..").locator("dd")).toHaveText(
      quantity,
    );
  }
  const currency = stats.getByText("system.currency.gp", { exact: true }).locator("../..");
  const item = stats.getByText("Guild Voucher", { exact: false }).locator("..");
  await expect(currency.locator("dd")).toHaveText("5");
  await expect(item.locator("dd")).toHaveText("2");
  await captureManagerUI(gm, info, "manager-statistics");
}

async function issueOtherInvoices(gm, payer, seed) {
  const second = await seedActor(gm);
  const third = await seedActor(gm, { shared: true });
  await issue(gm, second, "Cancelled booking", 9);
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
  await playerHistory.getByRole("combobox", { name: "Actor", exact: true }).selectOption(actorId);
  await expect(playerHistory.getByText("Guild dinner", { exact: true })).toBeVisible();
  await expect(playerHistory.getByText("Cancelled booking", { exact: true })).toBeHidden();
  await expect(playerHistory.getByText("Private courier", { exact: true })).toHaveCount(0);
  await expect(playerHistory.getByRole("combobox", { name: "Recipient", exact: true })).toHaveCount(
    0,
  );
  await expect(payer.locator("[data-invoice-manager]")).toHaveCount(0);
  expect(
    await payer.evaluate(() => game.modules.get("adventurers-ledger").api.openManager()),
  ).toBeUndefined();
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
  await manager.getByRole("button", { name: "Close Window" }).click();
  await gm.setViewportSize({ width: 1440, height: 1000 });
  await issueOtherInvoices(gm, payer, seed);
  await openManager(gm);
  await checkManagerHistory(manager, seed, info, gm);
  await checkStatistics(manager, gm, info);
  await checkPlayerHistory(payer, seed.actorId, info);
  await captureManagerUI(gm, info, "final-ui");
});

async function configureDinner(gm, manager) {
  await manager.getByRole("button", { name: "Configuration", exact: true }).click();
  await manager.getByRole("button", { name: "Configure transaction currencies" }).click();
  const editor = gm.getByRole("dialog", { name: "Configure transaction currencies" });
  await expect(editor).toBeVisible();
  await editor.getByRole("button", { name: "Close Window" }).click();
  await manager.getByRole("button", { name: "Catalog", exact: true }).click();
  await addNamedEntry(manager, "Service", "Dinner", async (editor) => {
    await editor.getByLabel("Static description").fill("Dinner at the observatory");
    await editor.getByLabel("gp", { exact: true }).fill("4");
  });
  await manager.getByRole("button", { name: "Places", exact: true }).click();
  await addNamedEntry(manager, "Place", "Observatory");
  await addNamedEntry(manager, "Place attachment", "Dinner booking", async (editor) => {
    await selectEntry(editor, "Service", /^Dinner /);
    await selectEntry(editor, "Place", /^Observatory /);
    await editor.getByLabel("gp", { exact: true }).fill("6");
  });
}

test("INV-M02 configuration, catalog, and places lead to an inline reusable quote", async ({
  world,
}, info) => {
  const { gm } = world;
  const { actorId } = await seedActor(gm);
  const manager = await openManager(gm);
  await verifyManagerKeyboard(manager);
  await manager.getByRole("button", { name: "Statistics" }).click();
  await expect(manager.getByText("There are no transactions.")).toBeVisible();
  await configureDinner(gm, manager);
  await manager.getByRole("button", { name: "Compose", exact: true }).click();
  await manager.getByRole("button", { name: "Send a service transaction" }).click();
  await manager.getByRole("combobox", { name: "Actor", exact: true }).selectOption(actorId);
  await selectEntry(manager, "Service", /^Dinner /);
  await selectEntry(manager, "Place", /^Observatory /);
  await manager.getByRole("button", { name: "Preview quote" }).click();
  await expect(manager.getByText("Cora is being charged 6 gp.")).toBeVisible();
  await captureManagerUI(gm, info, "manager-service-quote");
  await manager.getByRole("button", { name: "Send", exact: true }).click();
  await expect
    .poll(() => saved(gm, actorId, "Dinner at the observatory"))
    .toMatchObject({ status: "pending" });
  await manager.getByRole("button", { name: "History", exact: true }).click();
  await expect(manager.getByText(/Place: Observatory/)).toBeVisible();
  await captureManagerUI(gm, info, "final-ui");
  await verifyManagerDisabled(gm);
});
