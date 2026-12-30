import { test, expect } from "../helpers/world.js";

export function addObservers(gm) {
  return gm.evaluate(async () => {
    await foundry.documents.User.createDocuments([
      { name: "Relief GM", role: CONST.USER_ROLES.GAMEMASTER },
      { name: "Unrelated player", role: CONST.USER_ROLES.PLAYER },
    ]);
  });
}

export function resetCount(page) {
  return page.evaluate(
    () => game.messages.filter((entry) => entry.getFlag("adventurers-ledger", "lootReset")).length,
  );
}

export async function checkResetChat(gm, pages, label) {
  for (const page of [gm, ...pages]) await expect.poll(() => resetCount(page)).toBe(1);
  const notice = await gm.evaluate(() => {
    const die = game.messages.find((entry) => entry.flavor?.includes("invoices-loot-die"));
    const reset = game.messages.find((entry) => entry.getFlag("adventurers-ledger", "lootReset"));
    const names = (message) => message.whisper.map((id) => game.users.get(id)?.name).sort();
    return {
      actor: reset.author.id,
      manager: game.user.id,
      audience: names(reset),
      original: names(die),
      rolls: reset.rolls.length,
      content: reset.flavor,
    };
  });
  expect(notice.actor).toBe(notice.manager);
  expect(notice.audience).toEqual(notice.original);
  expect(notice.audience).not.toContain("Unrelated player");
  expect(notice.rolls).toBe(0);
  expect(notice.content).toContain(label);
  expect(notice.content).toContain("Everyone must choose Need or Pass again.");
  expect(notice.content).not.toContain("1d100");
  if (pages.length === 2) expect(notice.audience).toContain("Relief GM");
  else expect(notice.content).not.toContain("Copy");
}

export async function captureResetChat(gm) {
  await gm.locator('#sidebar-tabs [data-tab="chat"]').click();
  await gm.evaluate(() => ui.sidebar.expand());
  const card = gm.locator(".invoices-loot-chat--reset:visible").last();
  await expect(card).toContainText("Roll reset · Party and GMs");
  await expect(card.locator("strong")).toHaveText("Bonding ring · Copy 1 of 3");
  await expect.poll(() => card.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThan(2);
  await card.screenshot({ path: test.info().outputPath("reset-chat.png") });
  await card.evaluate((element) => {
    const message = element.closest(".chat-message");
    const padding = message.getBoundingClientRect().width - element.getBoundingClientRect().width;
    Object.assign(message.style, {
      position: "fixed",
      inset: "auto 400px 260px auto",
      zIndex: "1000",
      width: 320 + padding + "px",
    });
  });
  await expect.poll(async () => Math.round((await card.boundingBox()).width)).toBe(320);
  await card.screenshot({ path: test.info().outputPath("reset-chat-320.png") });
}
