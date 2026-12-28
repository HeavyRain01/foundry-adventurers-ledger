import test from "node:test";
import assert from "node:assert/strict";
import {
  registerNotificationHooks,
  whisper,
  playChime,
} from "../../../scripts/infrastructure/foundry/foundry-notifications.js";

function client(context) {
  const hooks = new Map();
  const users = new Map([
    ["gm", { id: "gm", isGM: true }],
    ["player", { id: "player", isGM: false }],
  ]);
  const game = { ready: true, user: users.get("player"), users };
  const foundry = {};
  const Hooks = {
    on(event, handler) {
      assert.ok(!hooks.has(event));
      hooks.set(event, handler);
    },
  };

  for (const [key, value] of Object.entries({ game, foundry, Hooks })) {
    const prior = Object.getOwnPropertyDescriptor(globalThis, key);

    globalThis[key] = value;
    context.after(() =>
      prior ? Object.defineProperty(globalThis, key, prior) : delete globalThis[key],
    );
  }

  return { game, hooks, foundry };
}

test("journal events skip migration and distinguish issuance, reminders and shared access grants", (context) => {
  const { hooks, game } = client(context);
  const calls = [];

  registerNotificationHooks({ issued: (...args) => calls.push(args), shared: (row) => row.shared });

  const create = hooks.get("createJournalEntry");
  const update = hooks.get("updateJournalEntry");
  const row = { shared: true };

  create(row, { ledgerMigration: true }, "gm");
  create(row, {}, "gm");
  update(row, {}, {}, "gm");
  game.user = game.users.get("gm");
  update(row, {}, {}, "gm");
  update(row, {}, { ledgerIssued: true }, "gm");
  update(row, {}, { ledgerReminder: true }, "gm");
  game.ready = false;
  create(row, {}, "gm");
  assert.deepEqual(calls, [
    [row, "gm"],
    [row, "gm", { accessChange: true }],
    [row, "gm"],
    [row, "gm", { accessChange: true, reminder: true }],
  ]);
});

test("chat binds only a GM-authored addressed link and rejects stale GM response callbacks", (context) => {
  const { hooks, game } = client(context);
  const arrivals = [];
  let current;

  registerNotificationHooks({
    arrival: (ids) => arrivals.push(ids),
    response: (message, element, valid) => {
      current = valid;
    },
  });

  const render = hooks.get("renderChatMessageHTML");
  const message = {
    getFlag: (module, key) => module === "adventurers-ledger" && key === "arrival" && ["one"],
    author: game.users.get("gm"),
    whisper: ["player"],
  };

  render({ ...message, whisper: ["other"] });
  render({ ...message, author: game.user });
  render({ ...message, getFlag: () => "one" });
  render(message);
  assert.deepEqual(arrivals, [["one"]]);
  game.user = game.users.get("gm");
  render(message);
  assert.equal(current(), true);
  game.user = game.users.get("player");
  assert.equal(current(), false);
});

test("private whispers contain only invoice IDs, suppress sound and exclude GMs and unknown users", async (context) => {
  const { foundry } = client(context);
  const sent = [];

  foundry.documents = { ChatMessage: { create: (...args) => sent.push(args) } };
  for (const recipient of ["player", "gm", "removed"])
    await whisper({ recipient, invoices: ["one"], actor: "Cora" }, "notice");
  assert.deepEqual(sent, [
    [
      {
        whisper: ["player"],
        sound: null,
        content: "notice",
        flags: { "adventurers-ledger": { arrival: ["one"] } },
      },
      { notify: false, scroll: false },
    ],
  ]);
});

test("the chime is local and blocked audio cannot prevent a banner", (context) => {
  const { foundry } = client(context);
  const calls = [];

  foundry.audio = {
    AudioHelper: {
      play: (...args) => {
        calls.push(args);

        return Promise.reject(Error("blocked"));
      },
    },
  };
  playChime();
  assert.deepEqual(calls, [
    [
      { src: "modules/adventurers-ledger/sounds/invoice-chime.wav", volume: 0.65, loop: false },
      false,
    ],
  ]);
  delete foundry.audio;
  assert.doesNotThrow(playChime);
});
