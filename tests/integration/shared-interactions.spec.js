import { writeReminder } from "./helpers/shared-reminder.js";
import { test, expect } from "./helpers/world.js";
import {
  setup,
  send,
  openHistory,
  scheduled,
  root,
  click,
  accept,
  ledger,
  balances,
} from "./helpers/shared-flow.js";
const stage = (page, name) => expect(root(page)).toHaveAttribute("data-stage", name);
const action = (page, type) => root(page).locator('[data-shared-action="' + type + '"]');
const amount = (page) => root(page).locator("[data-share-amount]");
const advance = (gm) => gm.evaluate(() => game.time.advance(172800));

async function authorize(flow) {
  const { player, partner } = flow;
  await click(player, "approve");
  await expect(root(partner)).toContainText("1 of 2");
  await click(partner, "approve");
  await stage(player, "paid");
}
test("a zero share still votes and a slider edit invalidates the previous approvals", async ({
  world,
}) => {
  const flow = await setup(world);
  const { player, partner, gm } = flow;
  await send(flow);
  await click(player, "approve");
  await expect(root(partner)).toContainText("1 of 2");
  await click(player, "withdrawVote");
  await root(player).locator("[data-share-slider]").press("Home");
  await expect(amount(partner)).toHaveValue("20");
  await expect(amount(player)).toHaveValue("0");
  await expect(root(partner)).toHaveAttribute("data-stage", "approval");
  expect((await ledger(partner))[0].shared.votes).toEqual([]);
  await authorize(flow);
  await stage(partner, "paid");
  expect(await balances(gm)).toEqual([20, 10]);
  expect((await ledger(gm))[0].shared.movements).toHaveLength(1);
});

async function rejectStaleReminder({ gm, player, partner }) {
  await openHistory(gm);
  await click(gm, "remind");
  const form = gm.getByRole("dialog", { name: "Send reminder" });
  await expect(form).toContainText("Payer");
  await click(player, "approve");
  await expect(root(partner)).toContainText("1 of 2");
  await form.getByRole("button", { name: "Send reminder" }).click();
  await expect(form.locator("[data-reminder-error]")).toContainText("split changed");
  await form.getByRole("button", { name: "Cancel" }).click();
  await expect(action(gm, "remind")).toBeFocused();
  expect((await ledger(gm))[0].shared.notices ?? []).toHaveLength(0);
}
test("one reminder reaches only the owner who still owes approval", async ({ world }) => {
  const flow = await setup(world);
  const { gm, player, partner } = flow;
  await send(flow);
  await rejectStaleReminder(flow);
  await expect(action(gm, "remind")).not.toContainText("Payer");
  await click(gm, "remind");
  await writeReminder(gm, "Private reminder for Elin", false);
  await expect(root(partner).locator(".invoices-reminder-text strong")).toHaveText(
    "Private reminder for Elin",
  );
  const [own] = await ledger(partner);
  await expect
    .poll(async () => (await ledger(player))[0].shared.revision)
    .toBe(own.shared.revision);
  expect((await ledger(player))[0].shared.notices).toEqual([]);
  expect(own.shared.notices).toHaveLength(1);
  await partner.reload();
  await expect(root(partner)).toContainText("Private reminder for Elin");
});

async function ownership({ gm, seed, other }, value) {
  await gm.evaluate(
    ({ other, userId, value }) => game.actors.get(other).update({ ["ownership." + userId]: value }),
    { other, userId: seed.payerId, value },
  );
}
test("missing ownership pauses delivery for everyone and restored access allows one issue", async ({
  world,
}) => {
  const flow = await setup(world, true);
  const { gm, player } = flow;
  await scheduled(flow);
  await ownership(flow, 0);
  await advance(gm);
  await stage(gm, "paused");
  expect(await ledger(player)).toHaveLength(0);
  await ownership(flow, 3);
  await advance(gm);
  await stage(player, "approval");
  expect(await ledger(player)).toHaveLength(1);
  expect(await balances(gm)).toEqual([20, 30]);
});
test("cancelling the scheduled group prevents delivery past its due time", async ({ world }) => {
  const flow = await setup(world, true);
  const { gm, player } = flow;
  await scheduled(flow);
  await click(gm, "cancel");
  await accept(gm);
  await stage(gm, "cancelled");
  await advance(gm);
  await expect(root(player)).toHaveCount(0);
  expect(await ledger(gm)).toHaveLength(0);
  expect(await ledger(player)).toHaveLength(0);
});

test("losing funds after approval blocks all transfers and owners can revise", async ({
  world,
}) => {
  const flow = await setup(world);
  const { gm, player, partner, other } = flow;
  await send(flow);
  await click(partner, "approve");
  await expect(root(player)).toContainText("1 of 2");
  await gm.evaluate(
    (actorId) => game.actors.get(actorId).update({ "system.currency.gp": 3 }),
    other,
  );
  await click(player, "approve");
  await expect(root(player).locator("[data-shared-error]")).toBeVisible();
  expect(await balances(gm)).toEqual([20, 3]);
  await click(partner, "withdrawVote");
  await root(partner).locator("[data-share-slider]").press("Home");
  await expect(amount(player)).toHaveValue("20");
  await stage(player, "approval");
});
