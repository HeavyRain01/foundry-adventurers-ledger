import { test, expect } from "./helpers/world.js";
import { seedDeliveryTable } from "./helpers/delivery-table.js";
import { seedActor } from "./helpers/invoice.js";
import { closeLedger, openLedger } from "./helpers/manager.js";
import { chooseRecipient } from "./helpers/recipients.js";
import { guidedPane, capture } from "./helpers/guided.js";
import { sizeComposePane } from "./helpers/compose-pane.js";

async function checkSingleSide(host, side) {
  await host.page().setViewportSize({ width: 2338, height: 2200 });
  const editor = host.locator(".invoices-term-editor:visible");
  const hint = host.locator("[data-compose-prompt] p");
  await expect(hint).toContainText(side === "price" ? "Choose Exchange" : "No payment is due");
  await expect(editor.locator("h3")).toHaveText(/Base (price|rewards)/);
  const field = editor.locator("[data-currency-amount]:visible").first();
  for (const width of [2128, 740, 356]) {
    await sizeComposePane(host, width);
    await capture(host, width === 356 ? side : side + "-" + width);
    const box = await editor.boundingBox();
    expect(box.width).toBeCloseTo(Math.min(width - 34, 1632), 0);
    expect((await field.boundingBox()).height).toBeGreaterThanOrEqual(44);
    const next = await host.locator("[data-guide-next]").boundingBox();
    expect(next.width).toBeGreaterThan(145);
  }
}

test("Returning to Quote keeps later steps available, routes through a new side and rebuilds Review", async ({
  world: { gm },
}) => {
  const host = await start(gm);
  const price = host.locator("[data-catalog-prices] [data-currency-label=gp]");
  await price.fill("5");
  await host.locator("[data-guide-review]").click();
  const review = host.locator(".invoices-review-page");
  await expect(review).toBeVisible();
  await host.locator("[data-step=quote]").click();
  await host.locator("[data-purpose] [value=exchange]").check();
  await expect(host.locator("[data-step=rewards]")).toHaveAttribute("data-attention", "");
  await host.locator("[data-step=review]").click();
  await expect(host).toHaveAttribute("data-guided-step", "rewards");
  await host.locator("[data-rewards] [data-currency-label=sp]").fill("2");
  await host.locator("[data-step=recipients]").click();
  await host.locator("[data-step=presentation]").press("Enter");
  await expect(host).toHaveAttribute("data-guided-step", "presentation");
  await host.locator("[data-step=price]").click();
  await price.fill("8");
  await host.locator("[data-step=review]").press("Enter");
  await expect(review).toBeVisible();
  await expect(review.locator(".invoices-invoice-charge-circles")).toContainText("8");
  await expect(review.locator(".invoices-invoice-reward-circles")).toContainText("2");
});

async function start(gm, purpose = "charge", width = 356) {
  const { actorId, payerId } = await seedActor(gm);
  const host = await guidedPane(gm, width);
  await expect(host.locator("[data-compose-view=guided]")).toBeChecked();
  await expect(host.locator("[data-guide-next]")).toBeDisabled();
  await host.locator("[name=title]").fill("Dinner at the Kingfisher");
  await host.locator('[data-purpose] [value="' + purpose + '"]').check();
  await capture(host, "quote");
  await host.locator("[data-guide-next]").click();
  await chooseRecipient(host, actorId, payerId);
  await host.locator("[data-guide-next]").click();
  return host;
}

test("A charge skips Rewards and stays intact across both views", async ({ world: { gm } }) => {
  const host = await start(gm);
  await expect(host).toHaveAttribute("data-guided-step", "price");
  const amount = host.locator("[data-catalog-prices] [data-currency-label=gp]");
  await amount.fill("-1");
  await expect(host.locator("[data-guide-next]")).toBeDisabled();
  await host.locator("[data-compose-view=full]").check();
  await expect(amount).toHaveValue("-1");
  await host.locator("[data-compose-view=guided]").check();
  await expect(amount).toBeFocused();
  await amount.fill("5");
  await expect(host.locator("[data-draft-summary] [data-side]")).toHaveCount(0);
  await expect(host.locator("[data-guide-review]")).toBeVisible();
  await checkSingleSide(host, "price");
  await host.locator("[data-compose-view=full]").check();
  await expect(host.locator("[data-rewards]")).toBeVisible();
  await host.locator("[data-compose-view=guided]").check();
  await expect(amount).toHaveValue("5");
  await host.locator("[data-guide-next]").click();
  await expect(host).toHaveAttribute("data-guided-step", "presentation");
  await expect(host.locator("[data-draft-summary]")).toContainText("5 Gold");
  await host.locator("[data-guide-review]").click();
  await expect(host.locator("[data-review-invoice]")).toBeVisible();
  await host.locator("[data-draft-back]").click();
  await expect(host).toHaveAttribute("data-guided-step", "presentation");
});

test("An exchange keeps both sides until confirmed removal", async ({ world: { gm } }) => {
  const host = await start(gm, "exchange", 740);
  const next = host.locator("[data-guide-next]");
  await host.locator("[data-catalog-prices] [data-currency-label=gp]").fill("5");
  await expect(host.locator("[data-guide-review]")).toBeHidden();
  await next.click();
  await expect(next).toBeDisabled();
  await expect(host.getByRole("combobox", { name: "Add currency" })).toHaveCount(0);
  await host.locator("[data-rewards] [data-currency-label=sp]").fill("2");
  await expect(host.locator("[data-guide-review]")).toBeVisible();
  await capture(host, "exchange");
  const charge = host.locator("[data-purpose] [value=charge]");
  await charge.click();
  await host.locator("[data-cancel-purpose]").press("Escape");
  await expect(host.locator("[data-purpose] [value=exchange]")).toBeFocused();
  await charge.click();
  await host.locator("[data-keep-both]").click();
  await expect(host.locator("[data-purpose] [value=exchange]")).toBeChecked();
  await charge.click();
  await host.locator("[data-cancel-purpose]").click();
  await expect(host.locator("[data-rewards] [data-currency-label=sp]")).toHaveValue("2");
  await charge.click();
  await host.locator("[data-remove-side]").click();
  await expect(host.locator("[data-rewards] [data-currency-label=sp]")).toHaveValue("");
  await expect(host).toHaveAttribute("data-guided-step", "price");
});

test("Reward only skips Price and issues through Review", async ({ world: { gm } }) => {
  const host = await start(gm, "reward");
  await expect(host).toHaveAttribute("data-guided-step", "rewards");
  await expect(host.getByRole("combobox", { name: "Add currency" })).toHaveCount(0);
  await host.locator("[data-rewards] [data-currency-label=sp]").fill("2");
  await expect(host.locator("[data-guide-review]")).toBeVisible();
  await checkSingleSide(host, "reward");
  await host.locator("[data-guide-review]").click();
  await host.locator('[data-action="issue"]').click();
  await expect
    .poll(() =>
      gm.evaluate(
        async () => (await game.modules.get("adventurers-ledger").api.listInvoices()).length,
      ),
    )
    .toBe(1);
});

test("Opening Compose never records a mode until the GM chooses one", async ({ world: { gm } }) => {
  await seedActor(gm);
  const app = await openLedger(gm);
  const pane = app.locator('[data-manager-panel="compose"]:visible');
  const read = () => gm.evaluate(() => game.user.getFlag("adventurers-ledger", "composeView"));
  await expect(pane.locator("[data-compose-view=guided]")).toBeChecked();
  expect(await read()).toBeUndefined();
  await pane.locator("[data-compose-view=full]").check();
  await closeLedger(gm);
  await openLedger(gm);
  await expect(pane.locator("[data-compose-view=full]")).toBeChecked();
  await expect.poll(read).toBe("full");
  await pane.locator("[data-compose-view=guided]").check();
  await expect.poll(read).toBe("guided");
});

test("Keyboard editing, RollTables and early review preserve the alert and timing", async ({
  world: { gm },
}) => {
  const tableId = await seedDeliveryTable(gm);
  const host = await start(gm);
  await host.locator("[data-catalog-prices] [data-currency-label=gp]").fill("5");
  await host.locator("[data-guide-next]").press("Enter");
  const pencil = host.locator("[data-description-edit]");
  await pencil.press("Enter");
  const editor = host.locator("[data-invoice-description] [contenteditable=true]");
  await editor.fill("Discard this text");
  await editor.press("Escape");
  await expect(pencil).toBeFocused();
  await pasteTable(host, tableId);
  await host.locator("[data-guide-next]").press("Enter");
  await host.locator("[data-player-alert] [value=open]").check();
  await host.locator("[data-schedule-mode] [value=once]").check();
  await host.locator("[data-clock]").fill("12:15");
  await host.locator("[data-step=price]").press("Enter");
  await host.locator("[data-guide-review]").press("Enter");
  const page = host.locator(".invoices-review-page");
  await expect(page.locator("[data-player-alert]")).toHaveCount(0);
  await expect(host.locator("[data-player-alert] [value=open]")).toBeChecked();
  await expect(page).toContainText("12:15");
  await page.locator("[data-draft-back]").press("Escape");
  await expect(host.locator("[data-guide-review]")).toBeFocused();
});

async function pasteTable(host, tableId) {
  await expect(host.locator("[data-table-list]")).toHaveCount(0);
  const target = host.locator("[data-drop-prompt]:visible");
  await target.focus();
  await target.evaluate((zone, id) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", "RollTable." + id);
    zone.dispatchEvent(new ClipboardEvent("paste", { bubbles: true, clipboardData }));
  }, tableId);
  await expect(host.locator("[data-table-result]")).toContainText("Use the gate");
}
