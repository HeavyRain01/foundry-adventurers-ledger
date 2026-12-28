import assert from "node:assert/strict";
import { test } from "node:test";
import { sharedDraft } from "../../../../../scripts/domains/transactions/shared/terms/shared-preview-core.js";
import { group, request } from "../shared-fixture.js";
import { fixture } from "../shared-service-fixture.js";

const timer = { preset: "once", due: 120, key: "world", rule: { kind: "once" } };

function courier(formula = "2d6") {
  const draft = group({ split: true });
  const coin = { kind: "actor", path: "system.crowns", label: "Crowns" };

  draft.quote.lines = [];
  draft.quote.description = "Party {{bonus}} and again {{bonus}}";
  draft.quote.catalog = {
    inputs: { parcels: 5 },
    rollPlan: {
      formulas: [{ name: "bonus", type: "inlineRoll", formula }],
      charges: [{ name: "bonus", tender: coin }],
      rewards: [{ expression: "(@parcels + @bonus) / 2", reward: coin }],
    },
  };

  return draft;
}

function party(result = 9) {
  const world = fixture();

  world.repository.rollInputs = async (quote) => {
    world.rolls++;
    assert.equal(quote.catalog.rollPlan.formulas.length, 1);

    return { bonus: result };
  };

  return world;
}

function delivered(world) {
  const record = world.current;

  assert.equal(record.status, "pending");
  assert.equal(record.deferredQuote, undefined);
  assert.equal(record.snapshot.catalog.rollPlan, undefined);
  assert.deepEqual(record.snapshot.catalog.rolls, { bonus: 9 });
  assert.equal(record.snapshot.description, "Party 9 and again 9");
  assert.equal(record.snapshot.lines[0].amount, 9);
  assert.equal(record.snapshot.rewards[0].amount, 7);
  assert.doesNotMatch(JSON.stringify(record), /estimated|≈|pendingRollTerms/);

  const totals = [0, 1].map((i) => record.shares.reduce((n, share) => n + share.amounts[i], 0));

  assert.deepEqual(totals, [9, 7]);
  assert.equal(world.rolls, 1);
}

test("five Actors share a single actual roll across costs, rewards and repeated tokens", async () => {
  const world = party();
  const draft = courier();
  const preview = sharedDraft(draft, world.repository.access("GM"));

  assert.equal(preview.snapshot.lines[0].amount, 7);
  assert.equal(preview.snapshot.rewards[0].amount, 6);
  assert.equal(preview.snapshot.rewards[0].estimated, true);
  assert.equal(preview.snapshot.description, "Party ≈7 and again ≈7");
  assert.equal(world.rolls, 0);

  const { issue } = world.service;

  assert.equal(await issue(draft, "Alice"), null);

  const results = await Promise.all([issue(draft, "GM"), issue(draft, "GM")]);

  assert.equal(results.filter(Boolean).length, 1);
  delivered(world);
  assert.equal(world.writes.length, 1);
});

test("fixed price offers survive a rolled reward and only actual quantities are saved", async () => {
  const world = party();
  const draft = courier();

  draft.quote.catalog.rollPlan.charges = [];
  draft.quote.lines = group().quote.lines;
  draft.offers = draft.recipients.map((pair, index) => ({
    ...pair,
    amounts: [index === 0 ? 40 : 15, index === 0 ? 6 : 0],
    fixed: [0, 1],
  }));
  await world.service.issue(draft, "GM");

  const { shares, initialBalance } = world.current;

  assert.deepEqual(
    shares.map((row) => row.amounts[0]),
    [40, 15, 15, 15, 15],
  );
  assert.deepEqual(
    shares.map((row) => row.amounts[1]),
    [2, 2, 1, 1, 1],
  );
  assert.deepEqual(initialBalance[0].fixed, [0]);
  assert.equal(world.rolls, 1);
});

test("a rolled price with no reward applies adjustment and Actor count once", async () => {
  const world = party();
  const draft = courier();
  const plan = draft.quote.catalog.rollPlan;

  plan.rewards = [];
  plan.charges[0].steps = [-50, 400];

  const preview = sharedDraft(draft, world.repository.access("GM"));

  assert.equal(preview.snapshot.lines[0].amount, 20);
  await world.service.issue(draft, "GM");
  assert.equal(world.current.snapshot.lines[0].amount, 25);
  assert.deepEqual(world.current.snapshot.rewards, []);
  assert.equal(world.rolls, 1);
});

test("a private schedule waits for delivery, even without an average, and wins only one race", async () => {
  const world = party();
  const { issue, submit } = world.service;

  await issue(courier("3d6kh2"), "GM", timer);

  const { snapshot, status } = world.current;

  assert.equal(status, "scheduled");
  assert.equal(snapshot.lines.length + snapshot.rewards.length, 0);
  assert.equal(snapshot.pendingRollTerms.length, 2);
  assert.equal(await submit(request(world.current, "due"), "GM"), null);
  assert.equal(await submit(request(world.current, "issueNow"), "Alice"), null);
  assert.equal(world.rolls, 0);
  world.now = 121;

  const due = request(world.current, "due");

  await Promise.all([submit(due, "GM"), submit({ ...due, type: "issueNow" }, "GM")]);
  delivered(world);
  assert.equal(world.current.issuedAt, 121);
  assert.equal(world.current.revision, 1);
  assert.equal(await submit(due, "GM"), null);
  assert.equal(world.rolls, 1);
});

test("an invalid result cannot publish estimates or silently roll again at the next tick", async () => {
  const world = party(null);
  const { issue, submit } = world.service;

  assert.deepEqual(await issue(courier(), "GM"), { error: "Shared.RollFailed" });
  assert.equal(world.writes.length, 0);
  await issue(courier(), "GM", timer);
  world.now = 121;
  await submit(request(world.current, "due"), "GM");
  assert.equal(world.current.status, "paused");
  assert.equal(world.current.issuedAt, undefined);
  assert.equal(world.current.rollFailed, true);
  assert.equal(await submit(request(world.current, "due"), "GM"), null);
  assert.equal(world.rolls, 2);
});

test("a hidden reward stays ineligible, and losing GM authority during a roll blocks publication", async () => {
  const world = party();
  const draft = courier();

  draft.quote.catalog.rollPlan.rewards[0].reward.secret = true;
  assert.equal(await world.service.issue(draft, "GM"), null);
  assert.equal(world.rolls, 0);
  world.repository.rollInputs = async () => {
    world.active = false;

    return { bonus: 9 };
  };
  assert.equal(await world.service.issue(courier(), "GM"), null);
  assert.equal(world.writes.length, 0);
});
