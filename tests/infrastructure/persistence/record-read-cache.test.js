import assert from "node:assert/strict";
import test from "node:test";
import { cachedRecordReader } from "../../../scripts/infrastructure/persistence/record-read-cache.js";

test("unchanged sealed records share a read and each caller gets its own result", async () => {
  let reads = 0;
  const read = cachedRecordReader(async (sealed) => {
    reads++;

    return { payload: sealed.payload };
  });
  const first = {},
    second = {};
  const sealed = { payload: "original", wrapped: ["key"] };
  const [a, b] = await Promise.all([
    read(first, "invoice", sealed),
    read(first, "invoice", sealed),
  ]);

  a.payload = "edited locally";
  assert.equal(b.payload, "original");
  await read(second, "invoice", sealed);
  await read(first, "invoice", { ...sealed });
  assert.equal(reads, 2);
  sealed.wrapped[0] = "new key";
  await read(first, "invoice", sealed);
  sealed.payload = "new contents";
  assert.equal((await read(first, "invoice", sealed)).payload, "new contents");
  assert.equal(reads, 4);
});
