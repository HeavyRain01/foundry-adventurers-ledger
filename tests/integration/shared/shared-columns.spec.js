import { useOriginalCoins } from "../helpers/invoice.js";
import { test, expect } from "../helpers/world.js";
import { capture } from "../helpers/shared-reports.js";
import { fillRewards } from "../helpers/rewards.js";
import { compose } from "../helpers/invoice.js";
import { chooseRecipient } from "../helpers/recipients.js";
import { root } from "../helpers/shared-flow.js";

async function roster(gm) {
  return gm.evaluate(async () => {
    const names = ["Elin", "Mira", "Aldren", "Vera", "Tomas", "Jory", "Dain", "Fia", "Edda"];
    const guests = [];
    for (const [index, name] of names.entries()) {
      const payerId = game.users.find((user) => user.name === (index ? "Bystander" : "Payer")).id;
      const portrait = ["RangerBow", "PaladinHammer", "WizardTome", "FighterShield"][index % 4];
      const actor = await foundry.documents.Actor.create({
        name,
        type: "character",
        img: "systems/dnd5e/tokens/heroes/" + portrait + ".webp",
        system: { currency: { gp: 60, sp: 8 } },
        ownership: { [payerId]: 3 },
      });
      guests.push({ actorId: actor.id, payerId });
    }
    return guests;
  });
}

async function start(gm, guests) {
  const form = await compose(gm, {
    ...guests[0],
    description: "Guild courier delivery",
    amount: 40,
  });
  for (const guest of guests.slice(1)) await chooseRecipient(form, guest.actorId, guest.payerId);
  await form.locator('[data-delivery="shared"]').click();
  await useOriginalCoins(gm);
  await form.locator("[data-catalog-prices] [data-currency-label=sp]").fill("20");
  await fillRewards(form, [
    ["sp", 20],
    ["cp", 40],
  ]);
  await form.locator("[data-custom-preview]").click();
  const review = gm.locator(".invoices-review-page");
  const preview = review.locator("[data-shared-preview]");
  await expect(preview.locator("tbody [data-shared-actor]")).toHaveCount(9);
  await checkBorders(preview, ".invoices-shared-recipient img");
  await checkViewerTiles(preview);
  await review.locator('.invoices-review-page__header nav [data-party-step="review"]').click();
  await expect(preview).toHaveAttribute("data-step", "review");
  await pinned(preview);
  await review.locator("[data-player-alert] input[value=open]").check();
  await review.locator('[data-action="issue"]').click();
  await expect(review).toBeHidden();
}

async function checkViewerTiles(panel) {
  const tiles = panel.locator(".invoices-shared-recipient .invoices-preview-recipient__actor");
  await expect(tiles).toHaveCount(10);
  const widths = await tiles.evaluateAll((items) => items.map((item) => item.offsetWidth));
  expect(Math.max(...widths) - Math.min(...widths)).toBeLessThanOrEqual(1);
  await expect(tiles.last()).toContainText("GM view");
  await expect(tiles.last().locator("img")).toHaveAttribute("src", "icons/svg/mystery-man.svg");
  await tiles.last().click();
  await expect(panel.locator("[data-manager-view]")).toBeChecked();
  await expect(panel.locator("[data-share-owner]")).toHaveCount(0);
  await tiles.first().click();
  await expect(panel.locator("[data-as-actor]").first()).toBeChecked();
}

async function checkBorders(panel, selector) {
  const portraits = panel.locator(selector);
  await expect(portraits.first()).toBeVisible();
  expect(
    await portraits.evaluateAll((nodes) =>
      nodes.every((img) => {
        const css = getComputedStyle(img);
        return css.borderRadius === "50%" && parseFloat(css.borderWidth) > 0;
      }),
    ),
  ).toBe(true);
}

async function positions(panel, atEnd) {
  return panel.locator("[data-party-scroll]").evaluate((view, end) => {
    view.scrollLeft = end ? view.scrollWidth : 0;
    const rect = (node) => node.getBoundingClientRect();
    const rows = view.querySelectorAll("thead th[rowspan],tbody th,tfoot th");
    const edges = Array.from(rows, (cell) => rect(cell).left);
    return {
      edges,
      left: rect(view).left,
      offset: view.scrollLeft,
      first: rect(view.querySelector("tbody td")).left,
    };
  }, atEnd);
}

async function pinned(panel) {
  const start = await positions(panel, false);
  const end = await positions(panel, true);
  for (const left of [...start.edges, ...end.edges]) {
    expect(Math.abs(left - start.left)).toBeLessThan(1);
  }
  expect(start.first - end.first).toBeCloseTo(end.offset, 0);
  return end.offset;
}

async function checkUpdate(panel) {
  const offset = await pinned(panel);
  const field = panel.locator("[data-share-amount]").first();
  await field.fill("8");
  const viewport = panel.locator("[data-party-scroll]");
  await expect(viewport.locator("tbody tr").first().locator("td").first()).toHaveText("8");
  await expect.poll(() => viewport.evaluate((node) => node.scrollLeft)).toBe(offset);
  await field.press("Enter");
  await expect(panel).toHaveAttribute("data-revision", "1");
  await expect.poll(() => viewport.evaluate((node) => node.scrollLeft)).toBe(offset);
}

async function keyboardScroll(panel) {
  const track = panel.locator("[data-party-scroll]");
  const position = () => track.evaluate((node) => node.scrollLeft);
  await track.press("ArrowRight");
  await expect.poll(position).toBeGreaterThan(0);
  await track.press("ArrowLeft");
  await expect.poll(position).toBe(0);
  await track.press("End");
  const limit = await track.evaluate((node) => node.scrollWidth - node.clientWidth);
  await expect.poll(position).toBe(limit);
  await track.press("Home");
  await expect.poll(position).toBe(0);
}

test("nine Actor names stay pinned when the currency columns overflow", async ({ world }) => {
  test.setTimeout(150000);
  const guests = await roster(world.gm);
  const player = await world.open("Payer");
  await start(world.gm, guests);
  const panel = root(player);
  await expect(panel.locator("[data-shared-actor]")).toHaveCount(9);
  await checkBorders(panel, "tbody th img");
  await capture(player, "price-rows", 594);
  await checkUpdate(panel);
  await capture(player, "scroll-price");
  await panel.locator('nav [data-party-step="rewards"]').click();
  await pinned(panel);
  await panel.locator('nav [data-party-step="review"]').click();
  await expect(panel).toHaveAttribute("data-step", "review");
  await capture(player, "scroll-first", 360);
  await keyboardScroll(panel);
  await pinned(panel);
  await capture(player, "scroll-last", 360);
  await expect(panel.locator("tfoot td[data-subtotal]")).toHaveCount(2);
});
