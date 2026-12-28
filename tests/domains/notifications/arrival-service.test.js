import assert from "node:assert/strict";
import test from "node:test";
import { createArrivalService } from "../../../scripts/domains/notifications/arrival-service.js";

const issued = {
  id: "one",
  status: "pending",
  snapshot: { recipientId: "player" },
  arrivalToken: "original",
};
const bystander = {
  ...issued,
  id: "other",
  snapshot: { recipientId: "other" },
  arrivalToken: "private",
};
const reminders = ["old", "latest"].map((alertToken) => ({ type: "reminder", alertToken }));
const reminded = { ...issued, history: { version: 1, events: reminders } };

function session(userId = "player") {
  const viewer = { id: userId, isGM: userId === "gm" };
  const writes = [];
  const repository = {
    viewer: () => viewer,
    isGM: (id) => ["gm", "second"].includes(id),
    receipts: () => [],
    saveReceipts: (tokens) => writes.push(tokens),
    read: (row) => row,
    list: () => [issued, bystander],
  };

  return { repository, viewer, writes, service: createArrivalService(repository) };
}

test("login restores only active addressed receipts and delivers the latest missed reminder", async () => {
  const { repository, service, writes } = session();

  repository.list = () => [
    reminded,
    bystander,
    { ...issued, id: "another", arrivalToken: "retained" },
  ];
  repository.receipts = () => ["private", "retained", "old", "expired"];

  const [row, ...rest] = await service.resume();

  assert.deepEqual(rest, []);
  assert.equal(row.reminderToken, "latest");
  assert.deepEqual(row.receipts, ["original", "latest"]);
  assert.deepEqual(writes, []);
  await service.acknowledge(row.receipts);
  assert.deepEqual(writes, [["retained", "original", "latest"]]);
  assert.deepEqual(await service.issued(reminded, "gm"), []);
  assert.deepEqual(await service.resume(), []);
});

test("shared access may arrive late but cannot grant a non-participant a notice or receipt", async () => {
  const { service, repository } = session();
  const shared = {
    ...issued,
    shares: [{ recipientId: "other" }],
    notices: [{ targets: [issued.snapshot], alertToken: "secret" }],
  };

  repository.list = () => [{ ...issued, shared }];
  assert.deepEqual(await service.resume(), []);
  assert.deepEqual(await service.destination(["one"]), { unavailable: true });
  shared.shares.push(issued.snapshot);

  const [row] = await service.issued(shared, "gm", { accessChange: true });

  assert.deepEqual(row.receipts, ["original", "secret"]);
  assert.deepEqual(await service.destination(["one"]), { id: "one", shared: true });
  await service.acknowledge(row.receipts);
  assert.deepEqual(await service.issued(shared, "gm", { accessChange: true }), []);
});

test("only originating GM hooks can whisper and GM sessions never acknowledge player receipts", async () => {
  const { service, repository, writes } = session("gm");

  repository.list = () => assert.fail("GM catch-up must not list records");
  assert.deepEqual(await service.resume(), []);
  assert.deepEqual(await service.issued(issued, "player"), []);
  assert.deepEqual(await service.issued(issued, "second"), []);

  const [notice] = await service.issued(reminded, "gm", { reminder: true });

  assert.equal(notice.recipient, "player");
  assert.equal(notice.reminderToken, "latest");
  await service.acknowledge(["original"]);
  assert.deepEqual(writes, []);
});

test("access must survive reads, trigger author changes and receipt writes", async () => {
  for (const change of [{ id: "other" }, { isGM: true }]) {
    const { viewer, service, writes } = session();
    const live = service.issued(issued, "gm");
    const resume = service.resume();
    const link = service.destination(["one"]);
    const write = service.acknowledge(["original"]);

    Object.assign(viewer, change);
    assert.deepEqual(await live, []);
    assert.deepEqual(await resume, []);
    assert.equal(await link, undefined);
    await write;
    assert.deepEqual(writes, []);
  }

  const { repository, service } = session();
  const stale = service.issued(issued, "gm");

  repository.isGM = () => false;
  assert.deepEqual(await stale, []);
});

test("queued receipt writes survive a rejection and accumulate without racing", async () => {
  const { repository, service, writes } = session();
  const first = Promise.withResolvers();
  const started = Promise.withResolvers();

  repository.saveReceipts = (tokens) => {
    writes.push(tokens);
    started.resolve();
    if (writes.length === 1) return first.promise;
  };

  const saving = service.acknowledge(["one"]);

  await started.promise;

  const next = service.acknowledge(["two"]);

  assert.deepEqual(writes, [["one"]]);
  first.reject(Error("flag update failed"));
  await assert.rejects(saving, /flag update failed/);
  await next;
  assert.deepEqual(writes, [["one"], ["one", "two"]]);
});

test("notice links recheck current Pending scope without acknowledging, viewing or issuing", async () => {
  const { repository, service, writes } = session();

  assert.deepEqual(await service.destination(["one"]), { id: "one", shared: false });
  assert.deepEqual(await service.destination(["other"]), { unavailable: true });
  assert.deepEqual(await service.destination(["one", "other"]), { unavailable: false });
  repository.list = () => [{ ...issued, status: "paid" }];
  assert.deepEqual(await service.destination(["one"]), { unavailable: true });
  assert.deepEqual(writes, []);
});

test("legacy unmarked invoices alert only on a live issue", async () => {
  const { repository, service } = session();
  const legacy = { ...issued, arrivalToken: undefined };

  repository.list = () => [legacy];
  assert.deepEqual(await service.resume(), []);
  assert.deepEqual(await service.issued(legacy, "gm", { accessChange: true }), []);
  assert.equal((await service.issued(legacy, "gm")).length, 1);
});
