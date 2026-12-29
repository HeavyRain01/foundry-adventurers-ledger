// Foundry can update a flag in place. Compare its sealed contents, including the key envelopes.
export function cachedRecordReader(open) {
  const documents = new WeakMap();

  return async (document, flag, sealed) => {
    let flags = documents.get(document);

    if (!flags) documents.set(document, (flags = new Map()));

    const signature = JSON.stringify(sealed);
    let entry = flags.get(flag);

    if (entry?.signature !== signature) {
      entry = { signature, pending: open(sealed, document) };
      flags.set(flag, entry);
    }
    try {
      return structuredClone(await entry.pending);
    } catch (error) {
      if (flags.get(flag) === entry) flags.delete(flag);
      throw error;
    }
  };
}
