import assert from "node:assert/strict";
import { test } from "node:test";
import { createSharedQuoteService } from "../../scripts/invoices/shared-quote-service.js";
import {
  access,
  act,
  approveAll,
  confirmAll,
  dinner,
  group,
  offer,
  request,
  treasure,
} from "./shared-fixture.js";

function worldAccess(world, userId) {
  return access(userId, {
    isGM: userId === "GM",
    sourcesAvailable: () => true,
    now: world.now,
    key: "world",
    paymentState: (actorId) => ({
      actorSource: { system: { crowns: world.balances[actorId] ?? 100 } },
    }),
  });
}

function fixture(initial) {
  let queue = Promise.resolve();
  const world = { current: initial, active: true, rolls: 0, writes: [], balances: {}, now: 100 };
  const repository = {
    isAuthority: () => world.active,
    withIssuanceLock(scope, task) {
      assert.match(scope, /^shared:/);
      queue = queue.then(task);
      return queue;
    },
    access: (userId) => worldAccess(world, userId),
    readShared: async () => structuredClone(world.current),
    rollD100: async (count) => {
      assert.equal(count, 2);
      world.rolls++;
      return [91, 48];
    },
    saveShared(record, expected, plans) {
      if ((world.current?.revision ?? null) !== expected) return false;
      world.current = structuredClone(record);
      world.writes.push({ record, plans });
      return true;
    },
  };
  return Object.assign(world, { repository, service: createSharedQuoteService(repository) });
}

test("only the authority can issue a prepared group once, and concurrent edits have one winner", async () => {
  const world = fixture();
  const { issue, submit } = world.service;
  assert.equal(await issue(group(), "Alice"), null);
  const sends = await Promise.all([issue(group(), "GM"), issue(group(), "GM")]);
  assert.deepEqual(sends, [{ id: "dinner", revision: 0, status: "pending" }, null]);
  const first = request(world.current, "offer", { actorId: "Mira", amounts: [50] });
  const second = { ...first, amounts: [60] };
  const replies = await Promise.all([submit(first, "Alice"), submit(second, "Alice")]);
  assert.equal(replies.filter(Boolean).length, 1);
  assert.deepEqual(world.current.shares[0].amounts, [50]);
  world.active = false;
  assert.equal(await submit({ ...second, revision: 1 }, "Alice"), null);
  assert.equal(world.writes.length, 2);
});

test("race a calendar tick with Issue now under the same reservation", async () => {
  const world = fixture();
  const { issue, submit } = world.service;
  const timer = { preset: "once", due: 120, key: "world", rule: { kind: "once" } };
  await issue(group(), "GM", timer);
  const early = request(world.current, "issueNow");
  assert.equal(await submit(early, "Alice"), null);
  world.now = 180;
  const events = await Promise.all([submit(early, "GM"), submit({ ...early, type: "due" }, "GM")]);
  assert.equal(events.filter(Boolean).length, 1);
  assert.equal(world.current.status, "pending");
  assert.deepEqual(
    world.writes.map(({ record }) => record.status),
    ["scheduled", "pending"],
  );
});

test("a stale or forged claimant cannot trigger a second roll", async () => {
  let record = offer(treasure(), "Mira", [200, 2, 1]);
  record = offer(record, "Vera", [100, 3, 1]);
  const contest = act(record, "Rowan", "proposeRoll", { actorId: "Vera", index: 2 });
  const world = fixture(contest);
  const action = request(contest, "agreeRoll", { actorId: "Mira", index: 2, dice: [1, 100] });
  const { submit } = world.service;
  assert.equal(await submit(action, "Kai"), null);
  assert.equal(world.rolls, 0);
  await Promise.all([submit(action, "Alice"), submit(action, "Alice")]);
  assert.equal(world.rolls, 1);
  assert.equal(world.current.rolls[0].winner, "Mira");
  assert.equal(world.writes.length, 1);
});

test("a change of authority during a roll prevents the old GM saving any result", async () => {
  let record = offer(treasure(), "Mira", [200, 2, 1]);
  record = offer(record, "Vera", [100, 3, 1]);
  const contest = act(record, "Rowan", "proposeRoll", { actorId: "Vera", index: 2 });
  const world = fixture(contest);
  world.repository.rollD100 = async () => {
    world.active = false;
    return [91, 48];
  };
  const action = request(contest, "agreeRoll", { actorId: "Mira", index: 2 });
  assert.equal(await world.service.submit(action, "Alice"), null);
  assert.deepEqual(world.current.rolls, []);
  assert.equal(world.writes.length, 0);
});

test("fresh balances gate confirmation and finalization, private steps stay off the public record", async () => {
  const world = fixture(dinner());
  const { submit } = world.service;
  world.balances.Aldren = 9;
  const confirm = request(world.current, "confirm", { actorId: "Aldren" });
  assert.equal(await submit(confirm, "Jo"), null);
  world.balances.Aldren = 10;
  assert.ok(await submit(confirm, "Jo"));
  world.current = approveAll(confirmAll(world.current));
  const finalize = request(world.current, "finalize");
  world.balances.Elin = 19;
  assert.equal(await submit(finalize, "Jo"), null);
  assert.equal(world.current.status, "pending");
  world.balances.Elin = 20;
  const responses = await Promise.all([submit(finalize, "Jo"), submit(finalize, "Alice")]);
  assert.deepEqual(responses, [
    { id: "dinner", revision: finalize.revision + 1, status: "settling" },
    null,
  ]);
  assert.equal(world.writes.at(-1).plans.length, 4);
  assert.equal(JSON.stringify(world.current).includes('"before"'), false);
});
test("replaying a refused finalization cannot collect funds after a later deposit", async () => {
  const world = fixture(approveAll(confirmAll(dinner())));
  world.balances.Mira = 2;
  const action = request(world.current, "finalize", { requestId: "1234abcd1234abcd" });
  assert.equal(await world.service.submit(action, "Jo"), null);
  assert.equal(world.current.rejected, true);
  assert.equal(world.current.status, "pending");
  world.balances.Mira = 100;
  assert.equal(await world.service.submit(action, "Jo"), null);
  assert.equal(world.current.status, "pending");
  assert.equal(world.writes.length, 1);
  const retry = request(world.current, "finalize", { requestId: "1234abcd1234abce" });
  assert.equal((await world.service.submit(retry, "Jo")).status, "settling");
  assert.equal(world.current.rejected, undefined);
});

test("the last live approval and private plans commit once, even with a competing GM proxy", async () => {
  const world = fixture();
  const { issue, submit } = world.service;
  await issue(group({ split: true }), "GM");
  for (const user of ["Alice", "Jo", "Rowan"])
    await submit(request(world.current, "approve"), user);
  const last = request(world.current, "approve");
  const proxy = request(world.current, "approveFor", { recipientId: "Kai" });
  world.balances.Mira = 0;
  assert.equal(await submit(last, "Kai"), null);
  assert.deepEqual(world.current.votes, ["Alice", "Jo", "Rowan"]);
  assert.equal(world.current.status, "pending");
  world.balances.Mira = 100;
  const saved = await Promise.all([submit(proxy, "GM"), submit(last, "Kai")]);
  assert.equal(saved.filter(Boolean).length, 1);
  assert.equal(world.current.status, "settling");
  assert.equal(world.current.revision, last.revision + 1);
  assert.equal(world.current.automaticSettlement, true);
  assert.equal(world.current.finalizedBy, undefined);
  assert.equal(world.writes.filter((entry) => entry.plans).length, 1);
  assert.equal(world.writes.at(-1).plans.length, 5);
  assert.equal(world.current.votes.length, 4);
  assert.equal(world.current.proxies[0].recipientId, "Kai");
});

test("rehearsal has no plan and an already approved pending split retains manual completion", async () => {
  const world = fixture();
  await world.service.issue(group({ split: true }), "GM");
  const rehearsal = approveAll(world.current);
  assert.equal(rehearsal.status, "pending");
  assert.deepEqual(world.current.votes, []);
  assert.equal(world.writes.length, 1);
  assert.equal(world.writes[0].plans, undefined);
  const reopened = fixture(rehearsal);
  assert.equal(await reopened.service.submit(request(rehearsal, "approve"), "Jo"), null);
  assert.equal(reopened.writes.length, 0);
  const result = await reopened.service.submit(request(rehearsal, "finalize"), "Jo");
  assert.equal(result.status, "settling");
  assert.equal(reopened.current.finalizedBy, "Jo");
  assert.equal(reopened.current.automaticSettlement, undefined);
  assert.equal(reopened.writes[0].plans.length, 5);
});
