import { checkPlayerBack, paneBack } from "../helpers/pane-back.js";
import { capturePane } from "../helpers/history-pane.js";
import { history, seedActor } from "../helpers/invoice.js";
import { seedHistorySamples } from "../helpers/history-records.js";
import { expect, test } from "../helpers/world.js";

async function gmHistory(gm, info) {
  const panel = await history(gm);
  const open = panel.getByRole("button", { name: "Guild courier delivery", exact: true }).first();
  const title = panel.locator("[data-history-open]").filter({ hasText: "Guild courier delivery" });

  await expect(open).toBeVisible();

  const headings = title
    .locator("xpath=ancestor::article")
    .locator(".invoices-history-card-terms h4");

  await expect(headings).toHaveText(["Price", "Rewards"]);

  const item = panel.getByRole("button", { name: "2 Courier Seal", exact: true }).first();

  await expect(item).toBeVisible();
  await verifyWideGrid(panel, info);
  await capturePane(panel, 828, info, "history-gm-grid-828");
  await item.click();

  const sheet = gm.locator(".application.sheet.item").last();

  await expect(sheet).toBeVisible();
  await sheet.getByRole("button", { name: "Close Window" }).click();
  await expect(item).toBeFocused();
  await title.focus();
  await gm.keyboard.press("Enter");
  await expect(panel.getByRole("term").filter({ hasText: /^User$/ })).toBeVisible();
  await expect(panel.getByText("Express delivery", { exact: true })).toBeVisible();
  await captureActions(panel, info);
  await panel.locator("[data-card-collection]").click();
  await expect(title).toBeFocused();
}

async function checkFiltersAndLinks(gm, info) {
  const panel = await history(gm);
  const status = panel.getByRole("combobox", { name: "Status" });

  await expect(status.locator('option[value="processing"]')).toHaveText("Needs review");
  await expect(status.locator('option[value="insufficient"]')).toHaveText("Insufficient funds");
  await expect(status.getByRole("option", { name: "Fulfilled", exact: true })).toHaveCount(0);
  await status.selectOption({ label: "Paid" });
  await expect(panel.locator("[data-history-open]", { hasText: "Stable and feed" })).toBeVisible();
  await status.selectOption({ label: "Accepted" });
  await expect(panel.locator("[data-history-open]")).toHaveText("Scout’s bounty");
  await expect(status.locator('option[value="denied"]')).toHaveText("Declined");
  await status.focus();
  await status.press("d");
  await expect(status).toHaveValue("denied");
  await expect(status).toHaveCSS("background-color", "rgb(56, 47, 35)");
  await expect(panel.getByText("No matching records")).toBeVisible();
  await capturePane(panel, 828, info, "history-filtered-empty-828");
  await panel.locator("[data-history-clear]").click();
  await status.selectOption("partial");

  const category = panel.getByRole("button", { name: "Transport", exact: true });

  await category.click();

  const destination = gm.locator('[data-manager-panel="categories"]');

  await expect(destination.getByRole("heading", { name: "Transport", exact: true })).toBeVisible();
  await (await paneBack(destination)).click();
  await expect(category).toBeFocused();
  await expect(status).toHaveValue("partial");
}

async function playerHistory(payer, info) {
  const panel = await history(payer);

  await expect(panel.locator("[data-history-open]")).toHaveCount(2);
  await expect(panel.locator("[data-history-open]", { hasText: "Stable and feed" })).toBeVisible();
  await capturePane(panel, 412, info, "history-player-grid-412");
  await panel.locator("[data-history-open]").filter({ hasText: "Guild courier delivery" }).click();
  await expect(panel.locator("[data-copy-transaction]")).toHaveCount(0);
  await expect(panel.locator("dt", { hasText: "User" })).toHaveCount(0);

  const recipientLabel = panel.locator("dt").filter({ hasText: /^Recipient$/ });

  await expect(recipientLabel.locator("+ dd")).toHaveText("Mira");
  await expect(panel.getByText("Outstanding", { exact: true }).locator("+ dd")).toContainText(
    /2 Gold\s+1 Courier Seal/,
  );
  await expect(panel.locator(".invoices-history-heading small img")).toHaveAttribute(
    "src",
    "icons/svg/wing.svg",
  );

  const recipient = panel.getByRole("button", { name: "Mira", exact: true });

  await recipient.click();

  const sheet = payer.locator(".application.sheet.actor").last();

  await expect(sheet).toBeVisible();
  await sheet.getByRole("button", { name: "Close Window" }).click();
  await expect(recipient).toBeFocused();
  await expect(panel.locator("[data-history-link]")).toHaveCount(1);
  await capturePane(panel, 412, info, "history-player-detail-412");
  await checkPlayerBack(panel);
}

async function restoreLegacyArtwork(gm) {
  await gm.reload();
  await gm.waitForFunction(() => game.ready);
  await expect
    .poll(() =>
      gm.evaluate(
        async () =>
          (await game.modules.get("adventurers-ledger").api.listInvoices()).find(
            (row) => row.status === "partial",
          )?.snapshot.catalog.categories[0].image,
      ),
    )
    .toBe("icons/svg/wing.svg");
}

test("History cards open role-specific records and preserve keyboard focus", async ({
  world,
}, info) => {
  const { gm, open } = world;
  const seed = await seedActor(gm, { shared: true });

  await seedHistorySamples(gm, seed);
  await restoreLegacyArtwork(gm);

  // Joining earlier can interrupt a view receipt's actor reservation on GM reload.
  const payer = await open("Payer");

  await gmHistory(gm, info);
  await checkFiltersAndLinks(gm, info);
  await playerHistory(payer, info);
  await capturePaidComment(gm, 828, info);
  await capturePaidComment(payer, 412, info);

  const bystander = await open("Bystander");
  const empty = await history(bystander);

  await expect(empty.getByText("No transactions yet")).toBeVisible();
  await capturePane(empty, 412, info, "history-first-empty-412");
});

async function capturePaidComment(page, width, info) {
  const panel = await history(page);

  await panel.getByRole("button", { name: "Stable and feed", exact: true }).click();

  const entry = panel.locator("li").filter({ hasText: "Stabling paid through next week." });

  await expect(entry.getByText("Fulfilled", { exact: true })).toBeVisible();
  await capturePane(panel, width, info, `stabling-response-${width}`);
}

async function saveOwnershipFailure() {
  const { createVault } = await import(
    "/modules/adventurers-ledger/scripts/infrastructure/persistence/invoice-vault.js"
  );
  const { writeInvoice } = await import(
    "/modules/adventurers-ledger/scripts/infrastructure/persistence/foundry-invoices.js"
  );
  const invoice = (await game.modules.get("adventurers-ledger").api.listInvoices()).find(
    (row) => row.status === "partial",
  );
  const event = {
    type: "responseIneligible",
    timestamp: Date.now(),
    status: "ineligible",
    userId: invoice.snapshot.recipientId,
  };

  invoice.history.events = [
    ...invoice.history.events.filter((row) => row.type !== "reminder"),
    event,
  ];
  invoice.status = "ineligible";
  await writeInvoice(game.journal.get(invoice.id), await createVault().encode(invoice));
}

async function verifyIssue(page, gm, info) {
  const panel = await history(page);

  await panel.getByRole("combobox", { name: "Status" }).selectOption({ label: "Payment issue" });
  await expect(panel.locator("[data-history-open]")).toHaveCount(1);
  await panel.locator("[data-history-open]").click();
  await expect(panel.locator(".invoices-history-status")).toHaveText("Payment issue");

  const reason = panel.getByRole("heading", { name: "Failure reason" });

  if (gm) await expect(reason.locator("+ p")).toHaveText("Recipient no longer owns the actor");
  else {
    await expect(reason).toHaveCount(0);
    await expect(panel.getByText(/no longer owns/i)).toHaveCount(0);
    await expect(panel.locator("li strong").filter({ hasText: /^Payment issue$/ })).toHaveCount(1);
  }
  await capturePane(panel, gm ? 828 : 412, info, gm ? "gm-payment-issue" : "player-payment-issue");
}

test("Payment issue groups ownership failures and shows the reason only to the GM", async ({
  world,
}, info) => {
  const { gm, open } = world;
  const payer = await open("Payer");
  const seed = await seedActor(gm);

  await gm.waitForFunction(
    (id) => game.users.get(id).getFlag("adventurers-ledger", "publicKeys"),
    seed.payerId,
  );
  await seedHistorySamples(gm, seed);
  await gm.evaluate(saveOwnershipFailure);
  await verifyIssue(gm, true, info);
  await verifyIssue(payer, false, info);
});

async function verifyWideGrid(panel, info) {
  await capturePane(panel, 2280, info, "history-gm-grid-2280");

  const columns = await panel
    .locator(".invoices-history-grid")
    .evaluate((grid) => getComputedStyle(grid).gridTemplateColumns.split(" "));

  expect(columns).toHaveLength(6);
}

async function captureActions(panel, info) {
  await expect(panel.locator("[data-copy-transaction]")).toBeVisible();
  await capturePane(panel, 828, info, "history-gm-detail-828");
  await capturePane(panel, 412, info, "history-gm-detail-412");
  await panel.locator(".invoices-history-record__actions").screenshot({
    path: info.outputPath("history-actions-412.png"),
  });
}
