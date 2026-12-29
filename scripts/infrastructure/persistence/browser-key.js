import { MODULE_ID } from "../../core/identity.js";

const KEY_STORE = "keypairs";

function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function keyDatabase() {
  const request = indexedDB.open(MODULE_ID, 1);

  request.onupgradeneeded = () => request.result.createObjectStore(KEY_STORE);

  return requestResult(request);
}

async function generateKey() {
  const algorithm = {
    name: "RSA-OAEP",
    hash: "SHA-256",
    modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]),
  };
  const keys = await crypto.subtle.generateKey(algorithm, false, ["wrapKey", "unwrapKey"]);

  return {
    id: crypto.randomUUID(),
    privateKey: keys.privateKey,
    publicKey: await crypto.subtle.exportKey("jwk", keys.publicKey),
  };
}

export async function loadBrowserKey(scope) {
  const database = await keyDatabase();
  const read = () =>
    requestResult(database.transaction(KEY_STORE).objectStore(KEY_STORE).get(scope));

  try {
    const existing = await read();

    if (existing) return existing;

    const generated = await generateKey();
    const store = database.transaction(KEY_STORE, "readwrite").objectStore(KEY_STORE);

    try {
      await requestResult(store.add(generated, scope));

      return generated;
    } catch (error) {
      if (error.name !== "ConstraintError") throw error;

      return read();
    }
  } finally {
    database.close();
  }
}
