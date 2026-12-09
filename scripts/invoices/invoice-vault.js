import { MODULE_ID } from "../core/identity.js";
import { isGmJournal } from "../journals/foundry-journals.js";
import { INVOICE_FLAG } from "../journals/journal-records-core.js";
import { loadBrowserKey } from "./browser-key.js";
import { INVOICE_VERSION } from "./invoice-core.js";
import { openRecord, sealRecord } from "./sealed-record.js";
import { cachedRecordReader } from "./record-read-cache.js";

export const KEY_FLAG = "publicKeys";

export function publicKeys(user) {
  const keys = user.getFlag(MODULE_ID, KEY_FLAG) ?? {};
  return Object.entries(keys)
    .filter(
      ([keyId, key]) =>
        /^[a-f0-9-]{36}$/.test(keyId) &&
        key?.kty === "RSA" &&
        key.alg === "RSA-OAEP-256" &&
        /^[\w-]{342}$/.test(key.n) &&
        key.e === "AQAB",
    )
    .map(([keyId, key]) => [keyId, { kty: key.kty, alg: key.alg, n: key.n, e: key.e }]);
}

async function register(browserKey) {
  if (!globalThis.isSecureContext) return false;
  const { id: keyId, publicKey } = await browserKey();
  if (!game.user.getFlag(MODULE_ID, KEY_FLAG)?.[keyId]) {
    await game.user.update({ [`flags.${MODULE_ID}.${KEY_FLAG}.${keyId}`]: publicKey });
  }
  return true;
}

async function encode(browserKey, record, recipientId) {
  const { id: keyId, publicKey } = await browserKey();
  const audience = game.users.filter((user) => user.isGM || user.id === recipientId);
  const keys = new Map(audience.flatMap(publicKeys));
  keys.set(keyId, publicKey);
  return sealRecord({ ...record, keyIds: Array.from(keys.keys()) }, [...keys.values()]);
}

async function read(readSealed, document) {
  const sealed = document?.getFlag(MODULE_ID, INVOICE_FLAG);
  if (!sealed || !globalThis.isSecureContext) return null;
  if (!isGmJournal(document)) return null;
  const invoice = await readSealed(document, INVOICE_FLAG, sealed);
  if (![1, 2, 3, 4, 5, 6, 7, INVOICE_VERSION].includes(invoice?.snapshot?.version)) return null;
  if (!game.user.isGM && invoice.snapshot.recipientId !== game.user.id) return null;
  return { ...invoice, id: document.id };
}

export function createVault() {
  let keyPromise;
  const browserKey = () => (keyPromise ??= loadBrowserKey(`${game.world.id}:${game.user.id}`));
  const readSealed = cachedRecordReader(async (sealed) =>
    openRecord(sealed, (await browserKey()).privateKey),
  );
  return {
    encode: (record) => encode(browserKey, record, record.snapshot.recipientId),
    encodeGM: (record) => encode(browserKey, record),
    async readGM(document, flag) {
      const sealed = document?.getFlag(MODULE_ID, flag);
      if (!sealed || !game.user.isGM || !globalThis.isSecureContext || !isGmJournal(document))
        return null;
      return readSealed(document, flag, sealed);
    },
    read: (document) => read(readSealed, document),
    register: () => register(browserKey),
    async openResponse(sealed) {
      if (!game.user.isGM || !globalThis.isSecureContext) return null;
      return openRecord(sealed, (await browserKey()).privateKey);
    },
  };
}

export function missingRecipientKeys(invoice, user) {
  return (
    (user.isGM || invoice.snapshot.recipientId === user.id) &&
    publicKeys(user).some(([keyId]) => !invoice.keyIds.includes(keyId))
  );
}
