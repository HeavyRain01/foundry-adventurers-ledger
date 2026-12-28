import assert from "node:assert/strict";
import { createSharedQuoteService } from "../../../../scripts/domains/transactions/shared/shared-quote-service.js";
import { access } from "./shared-fixture.js";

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

export function fixture(initial) {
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
