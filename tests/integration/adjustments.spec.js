import { seedPlace } from "./helpers/adjustments.js";
import { refreshOverride } from "./helpers/refresh-override.js";
import {
  filterAttachments,
  verifyAttachmentEditors,
  verifyVariation,
} from "./helpers/adjustments.js";
import { chooseRecipient } from "./helpers/recipients.js";
import { seedDndItems } from "./helpers/payment.js";
import { test, expect } from "./helpers/world.js";
import { catalogRecord } from "./helpers/service-list.js";
import { seedActor } from "./helpers/invoice.js";
import { openManager } from "./helpers/manager.js";

import { matchPaneWidth } from "./helpers/place-detail.js";

async function seed(gm) {
  const actor = await seedActor(gm);
  const { source } = await seedDndItems(gm, actor.actorId);
  const name = "Courier";
  const tender = '["actor","system.currency.gp",null,null]';
  const serviceId = await catalogRecord(gm, {
    kind: "service",
    name,
    parameters: [],
    terms: {
      source: { type: "text", text: "Deliver parcels." },
      price: [{ tender, amount: 8 }],
      rewards: [
        { tenderId: tender.replace("gp", "sp"), amount: 2 },
        { uuid: source, amount: 1 },
      ],
    },
  });
  await seedPlace(gm, serviceId, tender, name);
  return actor;
}

async function capture(pane, target, info, widths) {
  for (const width of widths) {
    await matchPaneWidth(pane, pane.page(), width);
    await target.screenshot({
      path: info.outputPath("adjust-" + width + ".png"),
      style: "#notifications {visibility:hidden}",
    });
    expect(await target.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
  }
}

async function editPlace(pane, info) {
  await pane
    .locator("[data-place-card]")
    .getByRole("button", { name: "Edit", exact: true })
    .click();
  const form = pane.getByRole("form", { name: "Edit Place" });
  const price = form.locator("[data-adjustment=price]");
  await dragPrice(form, price);
  await price.locator("[data-slider]").press("ArrowLeft");
  await expect(form.locator("[data-place-disclosure]")).toHaveAttribute("aria-expanded", "true");
  await price.locator("[data-percent]").fill("-50");
  await expect(form.locator("[data-adjusted-price]").first()).toContainText("8 → 4");
  await filterAttachments(form);
  await expect(form.locator("[data-adjusted-price]").last()).toContainText(/Fixed.*3/i);
  const more = form.locator("[data-term-breakdown]:visible");
  await more.press("Space");
  await expect(more).toBeFocused();
  await expect(form.locator("[data-adjusted-price]").last()).toContainText(/Copper|cp/);
  await form.locator("[data-expand-services]").click();
  await expect(form.locator("[data-expand-services]")).toBeFocused();
  await expect(form.locator("[data-place-disclosure]")).toHaveAttribute("aria-expanded", "false");
  await form.locator("[data-adjustment=rewards] [data-percent]").fill("150");
  await expect(form.locator("[data-manual]:visible")).toHaveCount(1);
  await expect(form.locator("[data-adjusted-rewards]").last()).toContainText("2 → 5");
  await form.locator("[data-adjustment=rewards] [data-percent]").press("Enter");
  await matchPaneWidth(pane, pane.page(), 1072);
  await verifyAttachmentEditors(form, info);
  await capture(pane, form, info, [800, 452]);
  await form.locator("[data-catalog-cancel]").click();
}

async function quote(pane, info) {
  const price = pane.locator("[data-adjustment=price]");
  const rewards = pane.locator("[data-adjustment=rewards]");
  await expect(price.locator("[data-percent]")).toHaveValue("−50%");
  await expect(rewards.locator("[data-percent]")).toHaveValue("+150%");
  await price.locator("[data-percent]").fill("+50");
  await expect(price).toContainText("8 → 12");
  await rewards.locator("[data-percent]").fill("-40");
  await expect(rewards).toContainText("2 → 1");
  await rewards.locator("[data-percent]").press("Enter");
  await expect(pane.locator("[data-adjustment-summary]")).toContainText("Enough");
  await capture(pane, pane, info, [1360, 326]);
  await rewards.locator("[data-percent]").fill("-75");
  await rewards.locator("[data-include-items]").check();
  await expect(rewards).toContainText("1 → 0");
  await expect(pane.locator("[data-adjustment-summary]")).not.toContainText("Guild Voucher");
  await price.locator("[data-percent]").fill("-101");
  await expect(price.locator("[data-adjustment-error]")).toBeVisible();
  await price.locator("[data-slider]").press("Home");
  await rewards.locator("[data-slider]").press("Home");
  await expect(pane.locator("[data-adjustment-message]")).toBeVisible();
  await expect(pane.locator("[data-catalog-preview]")).toBeDisabled();
  await expect(pane.getByRole("button", { name: "Just send" })).toBeDisabled();
  await rewards.locator("[data-reset-percent]").click();
  await expect(rewards.locator("[data-percent]")).toHaveValue("+150%");
  await expect(pane.locator("[data-adjustment-summary]")).toContainText("5");
}

test("Place adjustments load as replaceable quote presets", async ({ world }, info) => {
  test.setTimeout(120000);
  const { gm } = world;
  const actor = await seed(gm);
  const warning = gm
    .locator("#notifications .notification")
    .filter({ hasText: /screen resolution|increase your resolution/i });
  await gm.addLocatorHandler(warning.first(), () =>
    warning.evaluateAll((notes) => notes.forEach((note) => note.click())),
  );
  await gm.setViewportSize({ width: 1550, height: 2100 });
  const ledger = await openManager(gm);
  await ledger.getByRole("button", { name: "Places", exact: true }).click();
  const pane = ledger.locator("[data-manager-panel=places]");
  await editPlace(pane, info);
  await pane.locator("[data-place-card] [data-catalog-detail]").press("Enter");
  await ledger.getByRole("button", { name: "Start transaction for Courier", exact: true }).click();
  const compose = ledger.locator("[data-manager-panel=compose]:visible");
  await chooseRecipient(compose, actor.actorId, actor.payerId);
  await verifyVariation(compose);
  await quote(compose, info);
  await refreshOverride(ledger, compose, info);
  await sendAdjusted(compose, gm);
});

async function sendAdjusted(pane, gm) {
  await matchPaneWidth(pane, gm, 900);
  const price = pane.locator("[data-adjustment=price]");
  await price.locator("[data-percent]").fill("50");
  const editor = pane.locator("[data-catalog-prices]");
  await editor.locator("[data-currency-label=gp]").fill("10");
  await expect(price).toContainText("10 → 15");
  await editor.locator("[data-restore-terms]").click();
  await expect(price).toContainText("8 → 12");
  await pane.locator("[data-adjustment=rewards] [data-include-items]").check();
  await pane.locator("[data-adjustment=rewards] [data-percent]").fill("-75");
  await pane.locator("[data-catalog-preview]").click();
  const review = gm.getByRole("dialog", { name: "Review transaction" });
  await review.getByRole("button", { name: "Send to 1 recipient" }).click();
  await expect
    .poll(() =>
      gm.evaluate(async () => {
        const [invoice] = await game.modules.get("adventurers-ledger").api.listInvoices();
        if (!invoice) return null;
        return [
          invoice.snapshot.lines.map((line) => line.amount),
          invoice.snapshot.rewards.map((line) => line.amount),
        ];
      }),
    )
    .toEqual([[12], [1]]);
}

async function dragPrice(form, price) {
  const slider = price.locator("[data-slider]");
  await slider.scrollIntoViewIfNeeded();
  const { x, y, width, height } = await slider.boundingBox();
  const mouse = form.page().mouse;
  await mouse.move(x + width / 2, y + height / 2);
  await mouse.down();
  await mouse.move(x + width - 1, y + height / 2, { steps: 6 });
  await expect(form.locator("[data-adjusted-price]").first()).toBeVisible();
  await expect(form.locator("[data-adjusted-price]").first()).toContainText("8 → 16");
  expect((await slider.boundingBox()).y).toBe(y);
  await mouse.up();
  const field = price.locator("[data-percent]");
  await field.fill("-101");
  await expect(form.locator('button[type="submit"]')).toBeDisabled();
  await field.press("Escape");
  await expect(field).toHaveValue("+100%");
  await expect(form.locator('button[type="submit"]')).toBeEnabled();
  await form.locator("[data-expand-services]").click();
}
