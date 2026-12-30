import { expect } from "../helpers/world.js";
import { capture } from "../helpers/shared-reports.js";
import { root, click, ledger } from "../helpers/shared-flow.js";
export const need = (panel) => panel.locator('[data-loot-choice="need"]').click();
export const pass = (panel) => panel.locator('[data-loot-choice="pass"]').click();
export const roll = (panel) => panel.locator("[data-roll-loot]").click();

export async function rollPair(one, two) {
  let count = 0;
  const rounds = one.locator(".invoices-loot-roll-record");
  do {
    await Promise.all([roll(one), roll(two)]);
    await expect(rounds).toHaveCount(++count);
    await expect(two.locator(".invoices-loot-roll-record")).toHaveCount(count);
  } while (await one.locator("[data-roll-loot]").isVisible());
}

async function chatSnapshot(gm) {
  return gm.evaluate(async () => {
    const [invoice] = await game.modules.get("adventurers-ledger").api.listInvoices();
    const messages = game.messages.filter((message) =>
      message.getFlag("adventurers-ledger", "lootRound"),
    );
    const dice = game.messages.filter((message) => message.flavor?.includes("invoices-loot-die"));
    return {
      rolls: invoice.shared.rolls
        .flatMap((round) => round.scores.map((score) => score.score))
        .sort(),
      count: invoice.shared.rolls.length,
      summaries: messages.map((message) => [message.author.isGM, message.rolls.length]),
      dice: dice.map((message) => message.rolls[0].total).sort(),
      authors: dice.map((message) => message.author.isGM),
      recipients: [...messages, ...dice].map((message) => message.whisper.length),
      unique: new Set(dice.map((m) => m.author.id)).size,
    };
  });
}

export async function checkRolledDice(gm, proxy = false) {
  // The invoice update and the GM's subsequent chat post arrive independently.
  let results;
  await expect
    .poll(async () => {
      results = await chatSnapshot(gm);
      return results.count > 0 && results.summaries.length === results.count;
    })
    .toBe(true);
  expect(results.rolls.length).toBeGreaterThan(0);
  expect(results.dice).toEqual(results.rolls);
  expect(results.summaries).toEqual(Array(results.count).fill([true, 0]));
  expect(results.authors.includes(true)).toBe(proxy);
  expect(results.unique).toBeGreaterThanOrEqual(2);
  expect(results.recipients.every((count) => count >= 3)).toBe(true);
}

export async function passOthers(gm, others, first = 7) {
  const panel = root(gm);
  for (const [index, row] of others.entries()) {
    await panel.locator('[data-as-actor="' + row.actorId + '"]').check();
    await panel.locator('nav [data-party-step="rewards"]').click();
    await pass(panel);
    await expect(panel).toHaveAttribute("data-revision", String(first + index));
  }
}

export async function checkWaitingForThird(player) {
  await expect(
    root(player).locator("[data-roll-loot],[data-loot-step],[data-loot-amount]"),
  ).toHaveCount(0);
  await expect(root(player).locator("[data-party-scroll]")).toHaveCount(0);
  await expect(root(player).locator("[data-loot-distribution]")).toHaveCount(3);
  await expect(root(player).locator("[data-loot-distribution][data-winner]")).toHaveCount(0);
  const copy = root(player).locator('[data-loot-copy="3"]');
  await expect(copy).toContainText("2 of 3 answered");
  await expect(copy).toContainText("Bonding ring 3");
  await expect(root(player).locator('[data-award-copy="3"]')).toContainText("Bonding ring 3");
  const hint = root(player).locator("[data-party-feedback]");
  await expect(hint).toContainText("Alice 0/3");
  await expect(hint).not.toContainText("Bystander");
  await expect(hint).not.toContainText("Bonding ring");
}

export async function checkCopies(gm, shared) {
  const decided = shared.rolls.filter((entry) => entry.winner);
  expect(decided.map((entry) => entry.copy).sort()).toEqual([1, 2, 3]);
  for (const share of shared.shares) {
    const wins = decided.filter((entry) => entry.winner === share.actorId);
    expect(share.amounts[0]).toBe(wins.length);
    expect(wins.length).toBeLessThanOrEqual(3);
  }
  for (const round of shared.rolls.filter((entry) => entry.round === 1)) {
    const label = "Bonding ring " + round.copy;
    expect(new Set(round.scores.map((entry) => entry.actorId)).size).toBe(3);
    const results = root(gm).locator(".invoices-loot-roll-record", { hasText: label });
    await expect(results.first()).toBeVisible();
    const rounds = shared.rolls.filter((entry) => entry.copy === round.copy);
    const counts = await gm.evaluate(
      (text) => {
        const posts = game.messages.filter((message) => message.flavor?.includes(text));
        return [
          posts.filter((message) => message.flavor.includes("invoices-loot-die")).length,
          posts.filter((message) => message.getFlag("adventurers-ledger", "lootRound")).length,
        ];
      },
      "Copy " + round.copy + " of 3",
    );
    expect(counts).toEqual([
      rounds.reduce((n, entry) => n + entry.scores.length, 0),
      rounds.length,
    ]);
  }
}

export async function settleStack(gm, pages, revision) {
  for (const [index, page] of pages.entries()) {
    await click(page, "approve");
    if (index < pages.length - 1)
      await expect(root(gm)).toHaveAttribute("data-revision", String(revision + index + 1));
  }
  await expect(root(gm)).toHaveAttribute("data-stage", "paid");
  const [{ shared }] = await ledger(gm);
  const quantities = await gm.evaluate(
    (shares) =>
      shares.map(({ actorId }) =>
        game.actors
          .get(actorId)
          .items.filter((item) => item.name === "Bonding ring")
          .reduce((sum, item) => sum + item.system.quantity, 0),
      ),
    shared.shares,
  );
  expect(quantities).toEqual(shared.shares.map((row) => row.amounts[0]));
  expect(quantities.reduce((sum, value) => sum + value, 0)).toBe(3);
  const log = root(gm).locator(".invoices-settlement-history");
  await expect(log.locator("details")).not.toHaveAttribute("open", "");
  await capture(gm, "stack-history");
  await log.locator("summary").click();
  await expect(log.locator("details section")).toHaveCount(quantities.filter(Boolean).length);
  await capture(gm, "stack-transfers");
}

export async function rapid(page, selector, panel = root(page)) {
  await expect(panel.locator(selector)).toHaveCount(3);
  const locked = await panel.locator(selector).evaluateAll((buttons) =>
    [2, 0, 1].every((index) => {
      const button = buttons[index];
      const row = button.closest("[data-party-item]");
      if (button.disabled) return false;
      button.click();
      return (
        row.ariaBusy === "true" &&
        !row.querySelector("button:enabled,input:enabled") &&
        (!button.dataset.lootChoice || button.ariaPressed === "true")
      );
    }),
  );
  expect(locked).toBe(true);
}
export async function synced(pages, revision) {
  for (const page of pages)
    await expect(root(page)).toHaveAttribute("data-revision", String(revision));
}
export async function finishRolls(pages, gm, revision) {
  while ((await root(gm).getAttribute("data-stage")) === "rolling") {
    const pending = [];
    for (const page of pages) {
      const first = root(page).locator("[data-roll-loot]").first();
      if (await first.isVisible()) pending.push(first);
    }
    expect(pending.length).toBeGreaterThan(0);
    await Promise.all(pending.map((button) => button.click()));
    revision += pending.length;
    await synced([gm, ...pages], revision);
  }
  await checkRolledDice(gm);
  return revision;
}

export async function reviewRings(flow, late) {
  const { gm, form, seed, other } = flow;
  await form.getByRole("button", { name: "Review transaction" }).click();
  const panel = gm.locator("[data-shared-preview]");
  const actors = [seed.actorId, other, late.actorId];
  let revision = 0;
  for (const [phase, buttons] of ['[data-loot-choice="need"]', "[data-roll-loot]"].entries()) {
    for (const id of actors) {
      await panel.locator('[data-as-actor="' + id + '"]').check();
      await expect(panel.locator('[data-share-owner="' + id + '"]')).toBeVisible();
      await rapid(gm, buttons, panel);
      revision += 3;
      await expect(panel).toHaveAttribute("data-revision", String(revision));
    }
    if (phase === 1) await expect(panel.locator(".invoices-loot-roll-record")).toHaveCount(3);
  }
  await expect(panel.locator("[data-reset-roll]")).toHaveCount(0);
  expect(await ledger(gm)).toHaveLength(0);
  expect(
    await gm.evaluate(() =>
      game.messages.some((message) => message.flavor?.includes("invoices-loot-die")),
    ),
  ).toBe(false);
  await gm.locator("[data-player-alert] input[value=open]").check();
  await gm.getByRole("button", { name: "Send shared quote" }).click();
  await expect(root(gm)).toHaveAttribute("data-revision", "0");
  expect((await ledger(gm))[0].shared.rolls).toEqual([]);
}
