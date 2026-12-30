import { sendAndOpen } from "../helpers/review.js";
import { matchPaneWidth } from "../helpers/place-detail.js";
import { dropCatalogDocument, openCatalog } from "../helpers/catalog.js";
import { paneBack } from "../helpers/pane-back.js";
import { dropPriceItem, seedDndItems } from "../helpers/payment.js";
import { history, incoming, seedActor } from "../helpers/invoice.js";
import { chooseRecipient } from "../helpers/recipients.js";
import { seedEffect, seedServices } from "../helpers/service-list.js";
import { expect, test } from "../helpers/world.js";

async function restoreViewport(gm) {
  await gm.setViewportSize({ width: 1440, height: 1000 });
  await gm
    .locator("#notifications .notification")
    .filter({ hasText: /screen resolution/i })
    .evaluateAll((notes) => notes.forEach((note) => note.click()));
}

async function verifyHistory(gm, serviceId) {
  await restoreViewport(gm);
  await versionService(gm, serviceId, true);
  const panel = await history(gm);
  await expect(panel.locator('[data-side="price"] h4')).toHaveText("Modified price");
  await panel.evaluate((root) => {
    root.style.width = root.style.minWidth = root.style.maxWidth = "412px";
  });
  await panel.screenshot({ path: test.info().outputPath("gm-card-412.png") });
  await panel
    .locator(".invoices-history-record-card__title")
    .filter({ hasText: "Evening delivery" })
    .click();
  const recipients = panel.locator("[data-history-recipient]");
  await expect(recipients).toHaveCount(2);
  for (const user of ["Payer", "Bystander"]) {
    await recipients.filter({ hasText: user }).click();
    await expect(panel.locator(".invoices-history-record")).toContainText(user);
    await expect(panel.locator(".invoices-linked-versions")).toHaveCount(0);
    await expect(
      panel.locator('button[data-history-version="1"]').filter({ hasText: "Courier" }).first(),
    ).toContainText(/Courier.*v1/s);
    await expect(panel.locator(".invoices-service-terms-status")).toContainText("Modified price");
    if (user === "Payer") await captureTransaction(panel);
    if (user === "Payer") await verifyIssuedLink(gm, panel);
    else await verifyUnavailable(gm, panel, serviceId);
    await (await paneBack(panel)).click();
  }
}
test("catalog-prefilled unified Service quote sends reviewed terms to both recipients and reopens each from History", async ({
  world,
}) => {
  const { gm } = world;
  const payer = await world.open("Payer");
  const { actorId, payerId, bystanderId } = await seedActor(gm, { shared: true });
  await seedEffect(gm, actorId);
  const serviceId = await seedVersionedService(gm, actorId);
  const manager = await openCatalog(gm);
  await manager
    .locator('[data-service-card="' + serviceId + '"]')
    .getByRole("button", { name: "Start transaction" })
    .click();
  const form = gm.locator('[data-manager-panel="compose"]');
  await expect(form.locator("[name=serviceId]")).toHaveValue(serviceId);
  await overrideQuote(form, actorId);
  await chooseRecipient(form, actorId, payerId);
  await chooseRecipient(form, actorId, bystanderId);
  await saveList(form);
  await form.getByLabel("parcel", { exact: true }).fill("3");
  await form.getByRole("radio", { name: "Custom quote", exact: true }).check();
  await expect(form.locator("[data-recipient-total]")).toContainText("2 selected");
  await form.getByRole("radio", { name: "Service quote", exact: true }).check();
  await expect(form.getByLabel("parcel", { exact: true })).toHaveValue("3");
  await form.getByRole("button", { name: "Review transaction" }).click();
  await confirmServiceReview(gm);
  await expect(form).toBeHidden();
  await verifyHistory(gm, serviceId);
  await verifyPlayer(payer);
});

async function seedVersionedService(gm, actorId) {
  const { serviceId, categoryId } = await seedServices(gm, actorId);
  await versionService(gm, serviceId);
  await versionService(gm, categoryId);
  return serviceId;
}

async function saveList(form) {
  await form.getByRole("button", { name: "Save recipient list…" }).click();
  await form.getByLabel("List name").fill("North patrol");
  await form.getByRole("button", { name: "Save list", exact: true }).click();
  await expect(form.locator("[data-saved-list] option:checked")).toHaveText("North patrol");
}

async function captureTransaction(panel) {
  for (const width of [412, 828]) {
    await panel.evaluate((root, width) => {
      root.style.width = root.style.minWidth = root.style.maxWidth = width + "px";
    }, width);
    await panel
      .locator(".invoices-history-record")
      .screenshot({ path: test.info().outputPath("gm-detail-" + width + ".png") });
  }
}

async function verifyIssuedLink(gm, panel) {
  const link = panel
    .locator('button[data-history-version="1"]')
    .filter({ hasText: "Courier" })
    .first();
  await expect(panel.locator('[data-history-link^="currency:"] [class$="__version"]')).toHaveCount(
    0,
  );
  await expect(
    panel.locator("dd [data-history-version]").filter({ hasText: "Travel" }),
  ).toContainText(/Travel.*v1/s);
  await expect(panel.locator('[data-history-link^="list:"]')).toHaveCount(0);
  await expect(panel.getByText("North patrol", { exact: true })).toBeVisible();
  await link.press("Enter");
  const version = gm.locator('[data-revision="1"]:visible');
  await expect(version).toHaveJSProperty("open", true);
  await expect(version.locator("summary")).toBeFocused();
  await expect(gm.locator('[data-revision="2"]:visible')).toHaveJSProperty("open", false);
  await (await paneBack(version)).click();
  await expect(link).toBeVisible();
}

async function verifyUnavailable(gm, panel, serviceId) {
  await gm.evaluate(async (serviceId) => {
    const doc = game.journal.get(serviceId);
    const { record } = doc.getFlag("adventurers-ledger", "entityVersions");
    await doc.setFlag("adventurers-ledger", "entityVersions", { record: record.slice(1) });
  }, serviceId);
  const link = panel.locator("dd [data-history-version]").filter({ hasText: "Courier" });
  await link.click();
  const notice = gm.locator("[data-revision-unavailable]:visible");
  await expect(notice).toBeFocused();
  await expect(notice).toContainText("Version 1 is unavailable");
  await expect(gm.locator('[data-revision="2"]:visible')).toHaveJSProperty("open", false);
  await (await paneBack(notice)).click();
  await expect(link).toBeFocused();
}

async function overrideQuote(form, actorId) {
  const title = form.getByLabel("Transaction name", { exact: true });
  await expect(title).toHaveValue("Courier");
  await title.fill("");
  await title.press("Tab");
  await expect(title).toHaveValue("Courier");
  await title.fill("Evening delivery");
  const gp = '[data-currency-amount*="system.currency.gp"]';
  await form.locator("[data-catalog-prices]").locator(gp).fill("2");
  await form.locator("[data-rewards]").locator(gp).fill("1");
  const { source } = await seedDndItems(form.page(), actorId);
  await dropPriceItem(form, source);
  await dropCatalogDocument(form.locator("[data-rewards] [data-term-drop]"), source);
  await expect(form.locator("[data-reward-label]").last()).toHaveText("Guild Voucher");
}

async function confirmServiceReview(gm) {
  const review = gm.locator(".invoices-review-page:visible");
  await expect(review.getByText("Evening delivery", { exact: true })).toBeVisible();
  await expect(review.locator(".invoices-linked-versions")).toHaveCount(0);
  await expect(review.locator(".invoices-service-terms-status strong")).toHaveText(
    "Rewards changed",
  );
  await expect(review).not.toContainText(/Modified price|Price changed/);
  await matchPaneWidth(review, review.page(), 412);
  await review.screenshot({ path: test.info().outputPath("review-412.png") });
  await expect(review.locator("[data-charge-ratio]").first()).toHaveText("2/20");
  await expect(review.locator("[data-charge-ratio]")).toHaveCount(2);
  await expect(review.locator(".invoices-reward-indicator")).toHaveCount(3);
  await sendAndOpen(review, "Send to 2 recipients");
}

async function verifyPlayer(player) {
  const popup = incoming(player).first();
  await expect(popup).toBeVisible();
  await expect(popup).not.toContainText(/Modified price|Price changed/);
  await expect(popup.locator("[data-tip-choice]")).toHaveCount(6);
  await expect(popup.locator("[data-tip-choice]:checked")).toHaveValue("0");
  await popup.locator("[data-card-collection]").click();
  const panel = await history(player);
  await expect(panel.locator('[data-side="price"] h4')).toHaveText("Price");
  await panel.locator("[data-history-open]").first().click();
  await expect(panel.locator(".invoices-history-record")).toBeVisible();
  await expect(panel).not.toContainText(/Modified price|Price changed/);
  const versions =
    "[data-history-version],.invoices-history-entity__version,.invoices-linked-versions";
  await expect(panel.locator(versions)).toHaveCount(0);
}

async function versionService(gm, serviceId, newer = false) {
  await gm.evaluate(
    async ({ serviceId, newer }) => {
      const doc = game.journal.get(serviceId);
      const fields = doc.getFlag("adventurers-ledger", "catalogEntry");
      const record = [
        {
          number: 1,
          author: game.user.id,
          timestamp: Date.now(),
          fields,
          changes: Object.keys(fields),
        },
      ];
      if (newer)
        record.push({ ...record[0], number: 2, fields: { ...fields, name: "Updated courier" } });
      await doc.setFlag("adventurers-ledger", "entityVersions", { record });
    },
    { serviceId, newer },
  );
}
