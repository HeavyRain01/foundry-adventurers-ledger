import { expect, test } from "../helpers/world.js";
import { compose, seedActor, incoming, sendOneOff } from "../helpers/invoice.js";
import { chooseRecipient } from "../helpers/recipients.js";
import { fillRewards } from "../helpers/rewards.js";
import { compareWidth } from "../helpers/pane-width.js";

const panel = (page) => page.locator("[data-manager-panel]:visible:has(> [data-issued-id])");

test("An exchange pairs the terms and moves Done into the paid header", async ({ world }, info) => {
  const { gm, open } = world;
  const payer = await open("Payer");
  const seed = await seedActor(gm);
  const draft = await compose(gm, { ...seed, description: "Trading post exchange", amount: 5 });
  await fillRewards(draft, [["sp", 5]]);
  await draft.getByRole("checkbox", { name: /Secret reward.*sp$/ }).check();
  await sendOneOff(draft);
  const invoice = incoming(payer);
  await expect(invoice.locator(".invoices-reward-seal")).toBeVisible();
  await compareWidth(panel(payer), info, 1120, 1, "exchange");
  await pair(
    invoice.locator(".invoices-invoice-charge-circles"),
    invoice.locator(".invoices-invoice-reward-circles"),
  );
  await pair(
    invoice.locator(".invoices-invoice-details"),
    invoice.locator(".invoices-invoice-response"),
  );
  await invoice.locator("[data-action=accept]").click();
  await expect(invoice).toHaveAttribute("data-grant", "granted");
  const done = invoice.locator("header [data-grant-close]");
  await expect(done).toHaveText("Done");
  await expect(invoice.locator("[data-invoice-status]")).not.toHaveText("Pending");
  await compareWidth(panel(payer), info, 1120, 1, "exchange-settled");
  await done.click();
  await expect(invoice).toHaveCount(0);
});

async function pair(left, right) {
  const x = await left.boundingBox();
  const y = await right.boundingBox();
  expect(x.y).toBeCloseTo(y.y, 0);
  expect(x.x + x.width).toBeLessThan(y.x);
}

async function draftRewards(gm, mixed = false) {
  const first = await seedActor(gm);
  const second = await seedActor(gm);
  const uuid = await gm.evaluate(async (id) => {
    await game.actors.get(id).update({ name: "Aldren" });
    return (
      await foundry.documents.Item.create({
        name: "Jade ring",
        type: "loot",
        system: { quantity: 1 },
      })
    ).uuid;
  }, second.actorId);
  const third = mixed && (await seedActor(gm));
  if (third) await gm.evaluate((id) => game.actors.get(id).update({ name: "Vera" }), third.actorId);
  const draft = await compose(gm, { ...first, description: "The abandoned treasury" });
  await chooseRecipient(draft, second.actorId, second.payerId);
  if (third) await chooseRecipient(draft, third.actorId, third.payerId);
  await fillRewards(draft, [
    ["gp", 10],
    [{ uuid }, 3],
  ]);
  await draft.locator('[data-delivery="shared"]').click();
  await draft.locator("[data-player-alert] input[value=open]").check();
  return draft;
}

async function checkScroll(payer, root) {
  await payer.setViewportSize({ width: 1276, height: 625 });
  const header = root.locator(".invoices-party-invoice__header");
  const slider = root.locator("[data-share-slider]").first();
  const before = await slider.inputValue();
  await slider.hover();
  await payer.mouse.wheel(0, 320);
  await expect.poll(() => panel(payer).evaluate((p) => p.scrollTop)).toBeGreaterThan(0);
  await expect(slider).toHaveValue(before);
  await expect
    .poll(async () =>
      Math.abs((await header.boundingBox()).y - (await panel(payer).boundingBox()).y),
    )
    .toBeLessThan(3);
  await panel(payer).evaluate((p) => (p.scrollTop = 0));
}

test("Shared preview and live offers fill the pane, then settlement lists rolls before history", async ({
  world,
}, info) => {
  test.setTimeout(125000);
  const { gm, open } = world;
  const payer = await open("Payer");
  await previewShared(gm, info);
  const root = panel(payer).locator("[data-shared-root]");
  await expect(root.locator("[data-loot-item]")).toHaveCount(6);
  await compareWidth(panel(payer), info, 1252, 1, "shared-actors");
  await pair(root.locator("[data-share-owner]").first(), root.locator("[data-share-owner]").nth(1));
  await checkScroll(payer, root);
  await resolveLoot(root);
  await compareWidth(panel(payer), info, 1252, 1, "shared-rolls");
  await root.locator("[data-shared-action=approve]").click();
  await settled(gm, info);
});

async function resolveLoot(root, mixed = false) {
  const choices = await root.locator("[data-loot-choice=need]").all();
  for (const [index, need] of choices.entries()) {
    const button = mixed && index === 6 ? root.locator("[data-loot-choice=pass]").nth(index) : need;
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");
  }
  const roll = root.locator("[data-roll-loot]");
  await expect(roll.first()).toBeVisible();
  for (let i = 0; i < 18 && (await roll.count()); i++) {
    const revision = await root.getAttribute("data-revision");
    await roll.first().click();
    await expect(root).not.toHaveAttribute("data-revision", revision);
  }
  const records = root.locator(".invoices-loot-roll-record");
  await expect(records.nth(2)).toBeVisible();
  await pair(records.first(), records.nth(1));
}

async function settled(gm, info) {
  const record = panel(gm).locator("[data-shared-root]");
  await expect(record).toHaveAttribute("data-stage", "paid", { timeout: 30000 });
  await expect(record.locator(".invoices-settlement-history:last-child")).toBeVisible();
  await expect(record.locator(".invoices-party-invoice__header [data-party-done]")).toBeVisible();
  await expect(record.locator("[data-shared-action=copy]")).toBeVisible();
  await compareWidth(panel(gm), info, 1252, 1, "shared-settled");
  await pair(record.locator("[data-shared-action=copy]"), record.locator("[data-party-done]"));
  await compareWidth(panel(gm), info, 412, 1, "settled-narrow");
}

async function previewShared(gm, info) {
  const draft = await draftRewards(gm);
  await compareWidth(
    gm.locator('[data-manager-panel="compose"]:visible'),
    info,
    1414,
    1,
    "composer",
  );
  await draft.locator("[data-custom-preview]").click();
  const review = gm.locator(".invoices-review-page");
  const preview = review.locator("[data-shared-preview]");
  await expect(preview.locator("[data-shared-action=approve]")).toHaveCount(0);
  await expect(preview.locator("[data-share-slider]")).toHaveCount(2);
  await compareWidth(
    gm.locator('[data-manager-panel="compose"]:visible'),
    info,
    1252,
    1,
    "shared-preview",
  );
  expect((await preview.boundingBox()).width).toBeGreaterThan(1100);
  await review.locator("[data-action=issue]").click();
}

test("Mixed roll groups wrap as complete cards and keep scores on one row", async ({
  world,
}, info) => {
  test.setTimeout(135000);
  const { gm, open } = world;
  const player = await open("Payer");
  const draft = await draftRewards(gm, true);
  await draft.locator("[data-custom-preview]").click();
  await gm.locator(".invoices-review-page [data-action=issue]").click();
  const root = panel(player).locator("[data-shared-root]");
  await expect(root.locator("[data-loot-item]")).toHaveCount(9);
  await compareWidth(panel(player), info, 1252, 1, "three-actors");
  await resolveLoot(root, true);
  const groups = root.locator(".invoices-loot-roll-record__scores");
  await groups.last().scrollIntoViewIfNeeded();
  await compareWidth(panel(player), info, 1252, 1, "mixed-rolls");
  const sizes = await groups.evaluateAll((nodes) =>
    nodes.map((g) => ({
      count: g.children.length,
      rows: new Set(Array.from(g.children, (child) => child.offsetTop)).size,
      overflow: g.scrollWidth - g.clientWidth,
      top: g.parentElement.offsetTop,
    })),
  );
  expect(sizes.map((s) => s.count)).toEqual(expect.arrayContaining([2, 3]));
  expect(sizes.every((s) => s.rows === 1 && s.overflow < 2)).toBe(true);
  expect(sizes.at(-1).top).toBeGreaterThan(sizes[0].top);
});
