import { test, expect } from "../helpers/world.js";
import { setup, send, root, click, ledger, balances } from "../helpers/shared-flow.js";

async function registerRelief(gm, open) {
  const id = await gm.evaluate(
    async () =>
      (
        await foundry.documents.User.create({
          name: "Relief GM",
          role: CONST.USER_ROLES.GAMEMASTER,
        })
      ).id,
  );
  const relief = await open("Relief GM");
  await gm.waitForFunction(
    (id) => game.users.get(id).getFlag("adventurers-ledger", "publicKeys"),
    id,
  );
  const url = relief.url();
  const context = relief.context();
  await relief.close();
  await gm.waitForFunction(() => game.users.activeGM?.id === game.user.id);
  return async () => {
    const successor = await context.newPage();
    await successor.goto(url);
    await successor.waitForFunction(() => game.ready && game.users.activeGM?.id === game.user.id);
    return successor;
  };
}

async function competeWhileOffline(
  { gm, player, partner },
  act = (page) => click(page, "approve"),
) {
  await gm.close();
  await Promise.all(
    [player, partner].map(async (page) => {
      await page.waitForFunction(() => !game.users.activeGM);
      await act(page);
      await page.waitForFunction(() =>
        game.messages.some((message) => message.getFlag("adventurers-ledger", "sharedAction")),
      );
    }),
  );
}

async function resubmitStale({ player, partner }, successor) {
  await expect.poll(async () => (await ledger(successor))[0]?.shared.revision).toBe(1);
  const [invoice] = await ledger(successor);
  expect(invoice.shared.votes).toHaveLength(1);
  const stale = invoice.shared.shares.find(
    (row) => !invoice.shared.votes.includes(row.recipientId),
  );
  const waiting = stale.actorName === "Elin" ? partner : player;
  await expect(root(waiting).locator("[data-shared-error]")).toBeVisible();
  expect(await balances(successor)).toEqual([20, 30]);
  await click(waiting, "approve");
  await expect(root(player)).toHaveAttribute("data-stage", "paid");
}

// Hold a copy of the real issuance reservation in this disposable world.
async function reserveQuote(flow) {
  await flow.gm.evaluate(() => {
    const hook = Hooks.on("createJournalEntry", (entry) => {
      const lock = entry.getFlag("adventurers-ledger", "paymentLock");
      if (!lock || entry.name !== game.i18n.localize("INVOICES.IssuanceReservation")) return;
      globalThis.testIssuanceLock = lock;
      Hooks.off("createJournalEntry", hook);
    });
  });
  await send(flow);
  return flow.gm.evaluate(async () => {
    if (!globalThis.testIssuanceLock) throw Error("No issuance claim found");
    const claim = await foundry.documents.JournalEntry.create({
      name: "Test reservation",
      ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE },
      flags: { "adventurers-ledger": { paymentLock: globalThis.testIssuanceLock } },
    });
    return claim.id;
  });
}

test("a reserved shared quote waits for recovery and never clears the active claim", async ({
  world,
}) => {
  test.setTimeout(150000);
  const relief = await registerRelief(world.gm, world.open);
  const flow = await setup(world);
  const claimId = await reserveQuote(flow);
  await expect(root(flow.player)).toBeVisible();
  await competeWhileOffline(flow);
  const gm = await relief();
  const help = await gm.evaluate(() => game.i18n.localize("INVOICES.ReservationHelp"));
  await gm.waitForEvent("console", {
    predicate: (message) => message.type() === "warning" && message.text().includes(help),
    timeout: 45000,
  });
  expect((await ledger(gm))[0].shared.revision).toBe(0);
  await gm.evaluate(async (id) => {
    const claim = game.journal.get(id);
    if (claim?.name !== "Test reservation") throw Error("The GM's claim was not preserved");
    await claim.delete();
  }, claimId);
  await gm.reload();
  await gm.waitForFunction(() => game.ready && game.users.activeGM?.id === game.user.id);
  await resubmitStale(flow, gm);
  expect(await balances(gm)).toEqual([10, 20]);
});

test("registered GM takes over competing offline approvals without double settlement", async ({
  world,
}) => {
  test.setTimeout(150000);
  const successorPage = await registerRelief(world.gm, world.open);
  const flow = await setup(world);
  await send(flow);
  const { player, partner } = flow;
  await expect(root(player)).toBeVisible();
  await expect(root(partner)).toBeVisible();
  await competeWhileOffline(flow);
  const successor = await successorPage();
  await resubmitStale(flow, successor);
  await expect(root(partner)).toHaveAttribute("data-stage", "paid");
  await successor.reload();
  await successor.waitForFunction(() => game.ready && game.users.activeGM?.id === game.user.id);
  await expect.poll(async () => (await ledger(successor))[0]?.shared.status).toBe("paid");
  expect(await balances(successor)).toEqual([10, 20]);
  expect((await ledger(successor))[0].shared.movements).toHaveLength(2);
});

test("a new player browser after issue unlocks one shared quote without another delivery", async ({
  world,
}) => {
  const flow = await setup(world, true);
  await flow.player.close();
  await flow.gm.waitForFunction(() => !game.users.find((user) => user.name === "Payer").active);
  await send(flow);
  const player = await world.open("Payer");
  await expect(root(player)).toBeVisible({ timeout: 30000 });
  expect(await ledger(player)).toHaveLength(1);
  expect(await ledger(flow.gm)).toHaveLength(1);
  expect(await balances(flow.gm)).toEqual([20, 30]);
});

test("simultaneous offline amounts reconcile to one revision and never merge stale edits", async ({
  world,
}) => {
  test.setTimeout(150000);
  const relief = await registerRelief(world.gm, world.open);
  const flow = await setup(world);
  await send(flow);
  const { player, partner } = flow;
  const amount = (page) => root(page).locator("[data-share-amount]");
  await expect(amount(player)).toHaveValue("10");
  await expect(amount(partner)).toHaveValue("10");
  await competeWhileOffline(flow, async (page) => {
    await amount(page).fill(page === player ? "13" : "9");
    await amount(page).press("Enter");
  });
  const gm = await relief();
  await expect.poll(async () => (await ledger(gm))[0]?.shared.revision).toBe(1);
  const [{ shared }] = await ledger(gm);
  const payer = shared.shares.find((row) => row.actorName === "Cora").amounts[0];
  expect([1300, 1000]).toContain(payer);
  await expect(amount(player)).toHaveValue(String(payer / 100));
  await expect(amount(partner)).toHaveValue(payer === 1300 ? "10" : "9");
  expect(shared.shares.filter((row) => row.fixed?.length)).toHaveLength(0);
  expect(shared.votes).toEqual([]);
  expect(await balances(gm)).toEqual([20, 30]);
});
