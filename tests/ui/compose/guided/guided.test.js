import assert from "node:assert/strict";
import test from "node:test";
import { MODULE_ID } from "../../../../scripts/core/identity.js";
import {
  steps,
  routeFor,
  purposeFor,
  termStep,
  removalFor,
  firstIncomplete,
} from "../../../../scripts/ui/compose/guided/guided-core.js";
import { preferredView, rememberView } from "../../../../scripts/ui/compose/compose-preference.js";

test("Charge and Reward skip opposite editors, with independent optional inputs", () => {
  const charge = ["quote", "recipients", "price", "presentation", "delivery", "review"];
  const reward = ["quote", "recipients", "rewards", "presentation", "delivery", "review"];

  assert.deepEqual(routeFor("charge", false), charge);
  assert.deepEqual(routeFor("reward", false), reward);
  assert.deepEqual(routeFor("charge", true), charge.toSpliced(2, 0, "inputs"));
  assert.deepEqual(routeFor("reward", true), reward.toSpliced(2, 0, "inputs"));
  assert.deepEqual(routeFor("exchange", false), charge.toSpliced(3, 0, "rewards"));
  assert.deepEqual(routeFor("exchange", true), steps);
});

test("Existing terms select the route and only populated sides need confirmation", () => {
  const price = { price: true };
  const rewards = { rewards: true };
  const both = { ...price, ...rewards };

  assert.equal(purposeFor({}), "charge");
  assert.equal(purposeFor({}, "exchange"), "exchange");
  assert.equal(purposeFor(price), "charge");
  assert.equal(purposeFor(rewards), "reward");
  assert.equal(purposeFor(both), "exchange");
  assert.equal(termStep("exchange", rewards), "price");
  assert.equal(termStep("exchange", price), "rewards");
  assert.equal(removalFor("exchange", both), undefined);
  assert.equal(removalFor("reward", both), "price");
  assert.equal(removalFor("charge", both), "rewards");
  assert.equal(removalFor("charge", price), undefined);
});

test("Catalog launches use the first incomplete active step and never submit", () => {
  const errors = new Set(["price", "inputs", "rewards"]);

  assert.equal(firstIncomplete(steps, errors), "inputs");
  assert.equal(firstIncomplete(routeFor("reward", false), errors), "rewards");
  assert.equal(firstIncomplete(steps, new Set()), "delivery");
});

test("Reading a missing or invalid preference defaults to Guided without writing", () => {
  for (const [value, expected] of [
    [undefined, "guided"],
    ["compact", "guided"],
    ["full", "full"],
    ["guided", "guided"],
  ]) {
    const user = {
      getFlag: (id, key) => {
        assert.equal(id, MODULE_ID);
        assert.equal(key, "composeView");

        return value;
      },
    };

    assert.equal(preferredView(user), expected);
  }
});

test("A fast reopen sees the latest selection while each GM writes in order", async () => {
  const writes = [];
  let saved;
  const gate = Promise.withResolvers();
  const first = {
    getFlag: () => saved,
    async setFlag(id, key, value) {
      writes.push([id, key, value]);
      await gate.promise;
      saved = value;
    },
  };
  const other = { getFlag: () => "full" };
  const a = rememberView("full", first);

  assert.equal(preferredView(first), "full");

  const b = rememberView("guided", first);

  await Promise.resolve();
  assert.equal(preferredView(first), "guided");
  assert.equal(preferredView(other), "full");
  assert.deepEqual(writes, [[MODULE_ID, "composeView", "full"]]);
  gate.resolve();
  await Promise.all([a, b]);
  assert.equal(saved, "guided");
  assert.equal(writes.length, 2);
});

test("Only the latest failed preference warns and the next selection can succeed", async (t) => {
  const warnings = [];
  const old = { game: globalThis.game, ui: globalThis.ui };

  t.after(() => Object.assign(globalThis, old));
  globalThis.game = { i18n: { localize: (key) => key } };
  globalThis.ui = { notifications: { warn: (text) => warnings.push(text) } };

  let saved = "full";
  const user = { getFlag: () => saved, setFlag: () => Promise.reject(new Error("offline")) };

  await Promise.all([rememberView("full", user), rememberView("guided", user)]);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /Guided\.PreferenceFailed$/);
  assert.equal(preferredView(user), "full");
  user.setFlag = (_id, _key, view) => {
    saved = view;
  };
  await rememberView("guided", user);
  assert.equal(preferredView(user), "guided");
});
