const VERSION = 1;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function encodeBytes(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";

  for (let offset = 0; offset < bytes.length; offset += 8192) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  }

  return btoa(binary);
}

function decodeBytes(encoded) {
  return Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0));
}

async function wrapKey(publicKey, contentKey) {
  const algorithm = { name: "RSA-OAEP", hash: "SHA-256" };
  const imported = await crypto.subtle.importKey("jwk", publicKey, algorithm, false, ["wrapKey"]);

  return encodeBytes(await crypto.subtle.wrapKey("raw", contentKey, imported, algorithm));
}

export async function sealRecord(record, publicKeys) {
  const secret = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, [
    "encrypt",
  ]);
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const payload = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: nonce },
    secret,
    encoder.encode(JSON.stringify(record)),
  );
  const wrapped = await Promise.all(publicKeys.map((publicKey) => wrapKey(publicKey, secret)));

  return { version: VERSION, nonce: encodeBytes(nonce), payload: encodeBytes(payload), wrapped };
}

async function unwrapKey(wrappedKey, privateKey) {
  try {
    return await crypto.subtle.unwrapKey(
      "raw",
      decodeBytes(wrappedKey),
      privateKey,
      "RSA-OAEP",
      "AES-GCM",
      false,
      ["decrypt"],
    );
  } catch {
    return null;
  }
}

export async function openRecord(sealed, privateKey) {
  if (sealed?.version !== VERSION || !Array.isArray(sealed.wrapped)) return null;
  for (const wrappedKey of sealed.wrapped) {
    const secret = await unwrapKey(wrappedKey, privateKey);

    if (!secret) continue;
    try {
      const nonce = decodeBytes(sealed.nonce);
      const payload = decodeBytes(sealed.payload);
      const plaintext = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: nonce },
        secret,
        payload,
      );

      return JSON.parse(decoder.decode(plaintext));
    } catch {
      return null;
    }
  }

  return null;
}
