import { MODULE_ID } from "../../core/identity.js";
import { isGmJournal } from "../../journals/foundry-journals.js";
import { INVOICE_FLAG, isSealed } from "../../journals/journal-records-core.js";
import { loadBrowserKey } from "./browser-key.js";
import { INVOICE_VERSION } from "../../domains/transactions/invoices/invoice-core.js";
import { encodeNative, decodeNative } from "../../journals/native-core.js";
import { openRecord } from "./sealed-record.js";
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

async function read(readSealed, document) {
  const stored = document?.getFlag(MODULE_ID, INVOICE_FLAG);

  if (!stored || !globalThis.isSecureContext) return null;
  if (!isGmJournal(document)) return null;

  const invoice = !isSealed(stored)
    ? decodeNative(INVOICE_FLAG, stored)
    : await readSealed(document, INVOICE_FLAG, stored);

  if (![1, 2, 3, 4, 5, 6, 7, INVOICE_VERSION].includes(invoice?.snapshot?.version)) return null;
  if (
    !game.user.isGM &&
    (invoice.snapshot.recipientId !== game.user.id ||
      (!isSealed(stored) && !document.testUserPermission(game.user, "OBSERVER")))
  )
    return null;

  return { ...invoice, id: document.id };
}

export function createVault() {
  let keyPromise;
  const browserKey = () => (keyPromise ??= loadBrowserKey(`${game.world.id}:${game.user.id}`));
  const readSealed = cachedRecordReader(async (sealed) =>
    openRecord(sealed, (await browserKey()).privateKey),
  );

  return {
    encode: (record) => encodeNative(INVOICE_FLAG, record),
    encodeGM: (record, flag) => encodeNative(flag, record),
    async readGM(document, flag) {
      const stored = document?.getFlag(MODULE_ID, flag);

      if (!stored || !game.user.isGM || !globalThis.isSecureContext || !isGmJournal(document))
        return null;

      return !isSealed(stored) ? decodeNative(flag, stored) : readSealed(document, flag, stored);
    },
    read: (document) => read(readSealed, document),
    register: () => register(browserKey),
    async openParty(sealed) {
      if (!globalThis.isSecureContext) return null;

      return openRecord(sealed, (await browserKey()).privateKey);
    },
    async openResponse(sealed) {
      if (!game.user.isGM || !globalThis.isSecureContext) return null;

      return openRecord(sealed, (await browserKey()).privateKey);
    },
  };
}
