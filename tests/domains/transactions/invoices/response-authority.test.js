import assert from "node:assert/strict";
import test from "node:test";
import { acceptance, paymentFixture } from "./payment-fixture.js";

for (const stage of ["read", "freshDocument", "freshActor"]) {
  test("losing GM authority during " + stage + " prevents a payment or receipt write", async () => {
    for (const decision of ["accept", "view", "deny"]) {
      const { repository, service, state } = paymentFixture();
      const original = repository[stage];

      repository[stage] = (...args) => {
        repository.isAuthority = () => false;

        return original(...args);
      };
      repository.outcome = assert.fail;
      if (stage === "read") repository.withActorLock = assert.fail;
      await service.enqueue({ ...acceptance, decision, comment: "Test" });
      assert.deepEqual(state(), { status: "pending", balance: 10, deductions: 0 });
    }
  });
}

test("a fresh record for another Actor or recipient cannot use the original lock", async () => {
  for (const field of ["actorId", "recipientId"]) {
    const { invoice, repository, service, state } = paymentFixture();

    repository.withActorLock = async (id, task) => {
      assert.equal(id, "actor");
      invoice.snapshot[field] = "changed";
      await task();
    };
    repository.freshActor = assert.fail;
    repository.outcome = assert.fail;
    await service.enqueue(acceptance);
    assert.deepEqual(state(), { status: "pending", balance: 10, deductions: 0 });
  }
});

test("the active GM uses the current recipient after loading the Actor", async () => {
  const { invoice, actor, repository, service, state } = paymentFixture();
  let owner = true;

  repository.user = () => ({ owner });
  repository.freshActor = () => {
    owner = false;

    return actor;
  };
  repository.owns = (actor, user) => user.owner;
  repository.now = () => 123;
  await service.enqueue(acceptance);
  assert.deepEqual(state(), { status: "ineligible", balance: 10, deductions: 0 });
  assert.equal(invoice.history.events[0].timestamp, 123);
  assert.equal(invoice.history.events[0].type, "responseIneligible");
});
