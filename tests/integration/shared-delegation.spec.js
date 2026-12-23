import { test, expect } from "./helpers/world.js";
import { root, setup, click, send, ledger } from "./helpers/shared-flow.js";
import { fillRewards } from "./helpers/rewards.js";
import { checkRolledDice, need, pass, roll } from "./helpers/shared-rolls.js";
import { closeLedger } from "./helpers/manager.js";
import { capture } from "./helpers/shared-reports.js";

async function select(panel, actorId) {
  await panel.locator('[data-as-actor="' + actorId + '"]').check();
  await expect(
    panel.locator('[data-share-owner="' + actorId + '"] [data-share-slider]'),
  ).toBeVisible();
}

async function composeLoot(gm, form) {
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
  await form.locator("[data-catalog-prices] [data-currency-label=gp]").fill("");
  await fillRewards(form, [
    ["gp", 10],
    [{ uuid }, 1],
  ]);
  await form.getByRole("button", { name: "Review transaction" }).click();
}

async function startLoot({ gm, form, seed, other }) {
  await composeLoot(gm, form);
  const panel = gm.locator("[data-shared-preview]");
  for (const id of [seed.actorId, other]) {
    await select(panel, id);
    await need(panel);
    await expect(panel).toHaveAttribute("data-revision", id === other ? "2" : "1");
  }
  await roll(panel);
  await expect(panel).toHaveAttribute("data-revision", "3");
  await select(panel, seed.actorId);
  await roll(panel);
  await expect(panel.locator(".invoices-loot-roll-record")).toHaveCount(1);
  expect(await ledger(gm)).toHaveLength(0);
  expect(
    await gm.evaluate(() =>
      game.messages.some((message) => message.getFlag("adventurers-ledger", "lootRound")),
    ),
  ).toBe(false);
  await gm.locator("[data-player-alert] input[value=open]").check();
  await gm.getByRole("button", { name: "Send shared quote" }).click();
  await expect(root(gm)).toBeVisible();
  expect((await ledger(gm))[0].shared.rolls).toEqual([]);
}

async function resolve({ gm, player, other }) {
  const panel = root(gm);
  await select(panel, other);
  await capture(gm, "need-pass");
  await pass(panel);
  await expect(panel).toHaveAttribute("data-revision", "1");
  await need(panel);
  await expect(root(player)).toHaveAttribute("data-revision", "2");
  await need(root(player));
  await roll(root(player));
  await expect(panel).toHaveAttribute("data-revision", "4");
  await roll(panel);
  await expect(panel).toHaveAttribute("data-revision", "5");
  const rounds = panel.locator(".invoices-loot-roll-record");
  await expect(rounds).toHaveCount(1);
  while (await panel.locator("[data-roll-loot]").isVisible()) {
    const count = await rounds.count();
    await roll(root(player));
    await roll(panel);
    await expect(rounds).toHaveCount(count + 1);
  }
  await expect(panel.locator("[data-party-feedback]")).not.toContainText("changed the split");
  await checkRolledDice(gm, true);
  await inspectChat(gm);
}

async function captureDice(gm) {
  const dice = gm.locator(".invoices-loot-die:visible");
  for (const [text, filename] of [
    ["Cora", "player-die.png"],
    ["GM rolled for Bystander", "die.png"],
  ]) {
    const die = dice.filter({ hasText: text }).last();
    await die
      .locator("xpath=ancestor::li[1]")
      .screenshot({ path: test.info().outputPath(filename) });
  }
}

async function inspectChat(gm) {
  await closeLedger(gm);
  await gm.locator('#sidebar-tabs [data-tab="chat"]').click();
  await gm.evaluate(() => ui.sidebar.expand());
  const card = gm.locator(".invoices-loot-chat:visible").last();
  await expect(card).toContainText("Jade ring");
  await expect(card).toContainText("No items moved");
  await card.screenshot({ path: test.info().outputPath("chat.png") });
  await captureDice(gm);
  // Compare the same live card at the component's design width as well as native sidebar width.
  await card.evaluate((element) => {
    const message = element.closest(".chat-message");
    const padding = message.getBoundingClientRect().width - element.getBoundingClientRect().width;
    Object.assign(message.style, {
      position: "fixed",
      inset: "auto 40px 260px auto",
      width: 320 + padding + "px",
    });
  });
  await expect.poll(async () => Math.round((await card.boundingBox()).width)).toBe(320);
  await card.screenshot({ path: test.info().outputPath("chat-320.png") });
}

test("GM rehearses a contested item privately and rolls for a recipient in live chat", async ({
  world,
}) => {
  test.setTimeout(155000);
  const flow = await setup(world);
  await startLoot(flow);
  await resolve(flow);
});

test("GM changes an already approved Actor's price with the slider", async ({ world }) => {
  const flow = await setup(world);
  const { gm, player, partner, seed } = flow;
  await send(flow);
  await click(player, "approve");
  await expect(root(gm)).toHaveAttribute("data-revision", "1");
  await click(gm, "setAutoBalance");
  await expect(root(partner).locator("[data-share-amount]")).toBeDisabled();
  await expect(root(partner).locator("[data-share-slider]")).toBeDisabled();
  await expect(root(gm)).toHaveAttribute("data-revision", "2");
  await select(root(gm), seed.actorId);
  await capture(gm, "act-as");
  await root(gm).locator("[data-share-slider]").press("ArrowRight");
  await expect(root(partner).locator("[data-share-amount]")).toHaveValue("9");
  const notice = root(partner).locator("[data-party-feedback]");
  await expect(notice).toContainText("Only the GM");
  await expect(notice).toContainText("The GM changed the split");
  await expect(root(partner).locator("[data-shared-action=approve]")).toBeEnabled();
  await expect(notice).toContainText("The last approval settles");
  const [{ shared }] = await ledger(gm);
  expect(shared.votes).toEqual([]);
  expect(shared.shares.find((row) => row.actorId === seed.actorId).amounts).toEqual([1001]);
});
