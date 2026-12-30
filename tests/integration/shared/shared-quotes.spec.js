import { ledger } from "../helpers/shared-flow.js";
import { checkTreasure } from "../helpers/shared-history.js";
import { checkRolledDice, need, rollPair } from "./shared-rolls.js";
import { verifyActors, checkReports } from "../helpers/shared-reports.js";
import { fillRewards } from "../helpers/rewards.js";
import { sizeComposePane } from "../helpers/compose-pane.js";
import { test, expect } from "../helpers/world.js";
import { compose, seedActor, history } from "../helpers/invoice.js";
import { chooseRecipient } from "../helpers/recipients.js";
import { openManager, closeLedger } from "../helpers/manager.js";

const shared = (page) => page.locator("[data-shared-root]");
const action = (root, name) => root.locator('[data-shared-action="' + name + '"]');

async function secondActor(gm, owner) {
  return gm.evaluate(async (userId) => {
    const actor = await foundry.documents.Actor.create({
      name: "Elin",
      type: "character",
      ownership: { [userId]: 3 },
      system: { currency: { gp: 30 } },
    });
    return actor.id;
  }, owner);
}

async function start(gm, seed, other, owner) {
  const composer = await compose(gm, {
    ...seed,
    description: "Dinner at the Kingfisher",
    amount: 20,
  });
  await chooseRecipient(composer, other, owner);
  await composer.locator('[data-delivery="shared"]').click();
  await expect(composer.locator("[data-recipient-pair]:checked")).toHaveCount(2);
  await expect(composer.locator("[data-direct-delivery]")).toBeDisabled();
  await expect(composer.locator('[data-schedule-mode] [value="repeat"]')).toBeDisabled();
  await gm.setViewportSize({ width: 1680, height: 1550 });
  await sizeComposePane(composer, 1414);
  await composer.screenshot({ path: test.info().outputPath("compose.png") });
  return composer;
}

async function send(composer) {
  await composer.getByRole("button", { name: "Review transaction" }).click();
  const review = composer.page().locator(".invoices-review-page:visible");
  await review.locator("[data-player-alert] input[value=open]").check();
  await review.screenshot({ path: test.info().outputPath("review.png") });
  await review.getByRole("button", { name: "Send shared quote" }).click();
  await expect(review).toBeHidden();
}

async function balances(gm, actors) {
  return gm.evaluate(
    (ids) => ids.map((actorId) => game.actors.get(actorId).system.currency.gp),
    actors,
  );
}

async function approveAndPay(player, gm, actors) {
  const root = shared(player);
  expect(await balances(gm, actors)).toEqual([20, 30]);
  await expect(root).toContainText("The last approval settles");
  await action(root, "approve").click();
  await expect(action(root, "finalize")).toHaveCount(0);
  await expect(root).toHaveAttribute("data-stage", "paid", { timeout: 30000 });
  expect(await balances(gm, actors)).toEqual([10, 20]);
}

test("shared dinner collects separately from two Actors with one vote and one receipt", async ({
  world,
}) => {
  test.setTimeout(150000);
  const { gm, open } = world;
  const seed = await seedActor(gm);
  const second = await secondActor(gm, seed.payerId);
  const player = await open("Payer");
  const stranger = await open("Bystander");
  await send(await start(gm, seed, second, seed.payerId));
  const root = shared(player);
  await expect(root).toBeVisible();
  await expect(shared(stranger)).toHaveCount(0);
  await expect(root.locator("[data-share-slider]")).toHaveCount(2);
  await verifyActors(root, stranger);
  await expect(action(root, "approve")).toHaveCount(1);
  await approveAndPay(player, gm, [seed.actorId, second]);
  await closeLedger(gm);
  const panel = await history(gm);
  const card = panel.locator("article.invoices-shared-history-card");
  await expect(card).toContainText("Party paid");
  await expect(card).toContainText(/20 (gp|Gold)/);
  await expect(card).toContainText("2 of 2");
  await expect(card.locator(".invoices-history-record-card__recipients img")).toHaveCount(2);
  await checkReports(panel, second);
  await expect((await openManager(stranger)).locator("[data-history-open]")).toHaveCount(0);
});
async function treasure({ gm, open }) {
  const seed = await seedActor(gm);
  const other = await secondActor(gm, seed.bystanderId);
  const one = await open("Payer"),
    two = await open("Bystander");
  await one.setViewportSize({ width: 1440, height: 1450 });
  const uuid = await gm.evaluate(
    async () =>
      (
        await foundry.documents.Item.create({
          name: "Jade ring",
          type: "loot",
          system: { quantity: 1 },
        })
      ).uuid,
  );
  const form = await compose(gm, { ...seed, description: "Treasury chest" });
  await chooseRecipient(form, other, seed.bystanderId);
  await fillRewards(form, [
    ["gp", 10],
    [{ uuid }, 1],
  ]);
  await form.locator('[data-delivery="shared"]').click();
  await send(form);
  return { one: shared(one), two: shared(two), ids: [seed.actorId, other] };
}

async function resolveRing(one, two) {
  const field = one.locator("[data-share-amount]");
  await expect(field).toHaveValue("5");
  await field.fill("6");
  await field.press("Enter");
  await expect(two).toHaveAttribute("data-revision", "1");
  const other = two.locator("[data-share-amount]");
  await expect(other).toHaveValue("5");
  await other.fill("4");
  await other.press("Enter");
  await expect(one).toHaveAttribute("data-revision", "2");
  await need(one);
  await expect(two).toHaveAttribute("data-revision", "3");
  await expect(two).toHaveAttribute("data-stage", "choosing");
  await need(two);
  await rollPair(one, two);
  await one
    .locator("xpath=ancestor::*[@data-manager-panel][1]")
    .screenshot({ path: test.info().outputPath("roll.png") });
  await action(one, "approve").click();
  await expect(two).toContainText("1 of 2");
  await action(two, "approve").click();
  await expect(action(one, "finalize")).toHaveCount(0);
}

test("two players consent to a loot roll, approve and grant the chest only once", async ({
  world,
}) => {
  test.setTimeout(135000);
  const { one, two, ids } = await treasure(world);
  await resolveRing(one, two);
  await expect(two).toHaveAttribute("data-stage", "paid", { timeout: 30000 });
  const { gm } = world;
  expect(await balances(gm, ids)).toEqual([26, 34]);
  const awards = await gm.evaluate(async (ids) => {
    const [invoice] = await game.modules.get("adventurers-ledger").api.listInvoices();
    const winner = invoice.shared.rolls.at(-1).winner;
    const recipients = ids.filter((id) =>
      game.actors.get(id).items.some((item) => item.name === "Jade ring"),
    );
    return { winner, recipients };
  }, ids);
  expect(awards.recipients).toEqual([awards.winner]);
  await expect(two).toContainText("Jade ring");
  await checkRolledDice(gm);
  const firstActor = awards.winner === ids[0];
  await checkTreasure(firstActor ? one : two, firstActor);
  await closeLedger(gm);
  const panel = await history(gm);
  await expect(panel.locator("article.invoices-shared-history-card")).toContainText(
    "Party received",
  );
  await expect(panel.locator('[data-term-more="rewards"]')).toHaveText("+1 more");
  await checkReports(panel, ids[1], true);
});

const sharedCount = async (page) => (await ledger(page)).filter((row) => row.shared).length;

test("one-time shared schedule stays private, issues once and survives reconnect", async ({
  world,
}) => {
  test.setTimeout(150000);
  const { gm, open } = world;
  const seed = await seedActor(gm);
  const other = await secondActor(gm, seed.payerId);
  const player = await open("Payer");
  const form = await start(gm, seed, other, seed.payerId);
  await form.getByRole("radio", { name: "Schedule once" }).check();
  await form.locator("[data-clock]").fill("12:15");
  await form.getByRole("button", { name: "Review transaction" }).click();
  await gm.locator("[data-player-alert] input[value=open]").check();
  await gm.getByRole("button", { name: "Schedule delivery" }).click();
  await expect(gm.locator(".invoices-review-page:visible")).toBeHidden();
  expect(await sharedCount(player)).toBe(0);
  await expect(shared(player)).toHaveCount(0);
  await gm.evaluate(() => game.time.advance(172800));
  await expect(shared(player)).toBeVisible();
  await gm.evaluate(() => game.time.advance(172800));
  await player.reload();
  await player.locator("[data-invoice-manager]").click();
  await player.locator("[data-manager-panel=pending] [data-history-open]").first().click();
  await expect(shared(player)).toBeVisible({ timeout: 30000 });
  expect(await sharedCount(player)).toBe(1);
  expect(await sharedCount(gm)).toBe(1);
  expect(await balances(gm, [seed.actorId, other])).toEqual([20, 30]);
});
