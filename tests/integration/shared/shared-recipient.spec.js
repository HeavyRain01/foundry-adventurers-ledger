import { useOriginalCoins } from "../helpers/invoice.js";
import { createParty, ledger } from "../helpers/shared-flow.js";
import { test, expect } from "../helpers/world.js";
import { fillRewards } from "../helpers/rewards.js";
import { chooseRecipient } from "../helpers/recipients.js";
import { compose, seedActor } from "../helpers/invoice.js";
import { sizeComposePane } from "../helpers/compose-pane.js";

async function start(gm) {
  const payer = await seedActor(gm);
  await gm.evaluate(async ({ payerId: id, actorId }) => {
    await game.actors.get(actorId).update({ img: "systems/dnd5e/tokens/heroes/WizardTome.webp" });
    for (const name of ["Elin", "Zoe"])
      await foundry.documents.Actor.create({
        name,
        type: "character",
        ownership: { [id]: 3 },
        system: { currency: { sp: 8 } },
        img: "systems/dnd5e/tokens/heroes/PaladinHammer.webp",
      });
  }, payer);
  const form = await compose(gm, { ...payer, description: "Dinner", amount: 12 });
  await useOriginalCoins(gm);
  await form.locator("[data-catalog-prices] [data-currency-label=sp]").fill("8");
  await form.locator('[data-delivery="shared"]').click();
  return form;
}

async function selectOverflow(form, card) {
  await card.locator("[data-recipient-more]").click();
  const dialog = form.locator("[data-roster-dialog]");
  await expect(dialog.locator("[data-actor-weight]")).toHaveCount(0);
  await dialog
    .locator(".invoices-recipient-choice")
    .filter({ hasText: "Zoe" })
    .getByRole("checkbox")
    .check();
  await dialog.locator("[data-roster-close]").click();
  await expect(card.locator("[data-recipient-count]")).toHaveText(/2\s*\/\s*3/);
  await expect(card.getByRole("slider")).toHaveCount(0);
}

async function narrow(form, card) {
  await form.page().setViewportSize({ width: 1550, height: 1800 });
  await sizeComposePane(form, 326);
  await form.locator("[data-selected-only]").check();
  await card.screenshot({ path: test.info().outputPath("two-actors.png") });
  const tiles = card.locator(".invoices-recipient-choice:visible");
  const bounds = await tiles.evaluateAll((rows) => rows.map((r) => r.getBoundingClientRect()));
  expect(bounds[1].top).toBeGreaterThanOrEqual(bounds[0].bottom);
  expect(await card.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThan(2);
}

test("shared recipient keeps both Actors and currencies across filters and delivery changes", async ({
  world,
}) => {
  const form = await start(world.gm);
  const card = form.locator('[data-recipient-name="Payer"]');
  await selectOverflow(form, card);
  await narrow(form, card);
  await sizeComposePane(form, 1414);
  await form.locator("[data-selected-only]").uncheck();
  await form.locator('[data-recipient-status="online"]').click();
  await expect(card).toBeHidden();
  await form.locator('[data-delivery="separate"]').click();
  await form.locator('[data-delivery="shared"]').click();
  await expect(card.locator("[data-recipient-pair]:checked")).toHaveCount(2);
  await form.locator("[data-custom-preview]").click();
  const review = world.gm.locator("[data-shared-preview]");
  await expect(review.locator("[data-share-owner]")).toHaveCount(2);
  await expectFundedShares(review);
});

async function expectFundedShares(review) {
  const values = await review
    .locator("[data-share-owner]")
    .evaluateAll((owners) =>
      owners.map((node) =>
        Array.from(node.querySelectorAll("[data-share-amount]"), (field) => Number(field.value)),
      ),
    );
  expect(values).toEqual(
    expect.arrayContaining([
      [12, 0],
      [0, 8],
    ]),
  );
}

async function treasure(gm) {
  const party = await createParty(gm);
  const form = await compose(gm, { ...party[0], description: "The abandoned treasury" });
  for (const guest of party.slice(1)) await chooseRecipient(form, guest.actorId, guest.payerId);
  await fillRewards(form, [["gp", 500]]);
  await form.locator('[data-delivery="shared"]').click();
  await form.locator("[data-selected-only]").check();
  return form;
}

test("shared recipient starts treasure equally with every player voting when scheduled", async ({
  world,
}) => {
  const { gm } = world;
  await gm.setViewportSize({ width: 1680, height: 1800 });
  const form = await treasure(gm);
  await sizeComposePane(form, 1414);
  await expect(form.locator("[data-approver],[data-actor-share]")).toHaveCount(0);
  await form.screenshot({ path: test.info().outputPath("treasure.png") });
  await form.getByRole("radio", { name: "Schedule once" }).check();
  await form.locator("[data-clock]").fill("12:15");
  await form.screenshot({ path: test.info().outputPath("scheduled.png") });
  await form.locator("[data-custom-preview]").click();
  const review = gm.locator(".invoices-review-page:visible");
  await expect(review.locator("[data-review-count]")).toContainText("Everyone");
  await review.locator('[data-action="issue"]').click();
  await expect(review).toBeHidden();
  expect(await ledger(gm)).toHaveLength(0);
  await gm.evaluate(() => game.time.advance(172800));
  await expect.poll(() => ledger(gm)).toHaveLength(1);
  const [record] = await ledger(gm);
  expect(record.shared.snapshot.approvers).toHaveLength(4);
  expect(record.shared.shares.map((row) => row.amounts)).toEqual(Array(4).fill([12500]));
});
