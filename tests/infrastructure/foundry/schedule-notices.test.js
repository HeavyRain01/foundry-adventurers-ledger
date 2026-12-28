import assert from "node:assert/strict";
import test from "node:test";
import { foundryNotices } from "../../../scripts/infrastructure/foundry/schedule-notices.js";

test("retry after a saved whisper reuses its ID without sending another message", async (t) => {
  const messages = new Map();
  const notice = { user: "Payer", id: "notice" };
  let attempts = 0;

  async function create(message, options) {
    attempts++;
    assert.deepEqual(options, { keepId: true });
    messages.set(message._id, message);
    throw Error("connection lost after write");
  }

  globalThis.game = { messages };
  globalThis.foundry = { documents: { ChatMessage: { create } } };
  t.after(() => {
    delete globalThis.game;
    delete globalThis.foundry;
  });

  const notices = foundryNotices(() => "updated");

  await assert.rejects(notices.send(notice), /connection lost/);
  await notices.send(notice);
  assert.equal(attempts, 1);
  assert.deepEqual(messages.get("notice"), {
    _id: "notice",
    whisper: ["Payer"],
    content: "updated",
  });
});
