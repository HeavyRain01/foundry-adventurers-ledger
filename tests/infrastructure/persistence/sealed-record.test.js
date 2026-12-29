import assert from "node:assert/strict";
import { test } from "node:test";
import {
  openRecord,
  sealRecord,
} from "../../../scripts/infrastructure/persistence/sealed-record.js";

function browserKeys() {
  return crypto.subtle.generateKey(
    {
      name: "RSA-OAEP",
      hash: "SHA-256",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
    },
    false,
    ["wrapKey", "unwrapKey"],
  );
}

test("only registered readers can open an authenticated sealed invoice", async () => {
  const [gm, recipient, bystander] = await Promise.all([
    browserKeys(),
    browserKeys(),
    browserKeys(),
  ]);
  const publicKeys = await Promise.all(
    [gm, recipient].map((device) => crypto.subtle.exportKey("jwk", device.publicKey)),
  );
  const record = { description: "Dinner for two", value: 5, status: "pending" };
  const sealed = await sealRecord(record, publicKeys);

  assert.deepEqual(await openRecord(sealed, gm.privateKey), record);
  assert.deepEqual(await openRecord(sealed, recipient.privateKey), record);
  assert.equal(await openRecord(sealed, bystander.privateKey), null);
  assert.equal(await openRecord({ ...sealed, payload: sealed.nonce }, gm.privateKey), null);
});
