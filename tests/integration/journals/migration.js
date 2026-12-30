// Run in a development world as the active GM, then reload in the same browser.
// await (await import("/modules/adventurers-ledger/tests/integration/journals/migration.js")).seed()
async function prepare() {
  const moduleId = "adventurers-ledger";
  if (
    !game.ready ||
    !game.modules.get(moduleId)?.active ||
    game.users.activeGM?.id !== game.user.id
  )
    throw Error("Open a Ledger world as the active GM first.");
  const root = foundry.utils.getRoute("modules/adventurers-ledger/scripts") + "/";
  const { needsMigration } = await import(
    root + "infrastructure/persistence/journals/migration.js"
  );
  if (needsMigration()) throw Error("Reload to finish the pending migration first.");
  const { loadBrowserKey } = await import(root + "infrastructure/persistence/browser-key.js");
  const { sealRecord } = await import(root + "infrastructure/persistence/sealed-record.js");
  const { publicKey } = await loadBrowserKey(game.world.id + ":" + game.user.id);
  return { moduleId, publicKey, sealRecord };
}
function records() {
  const recipient = {
    actorId: foundry.utils.randomID(),
    actorName: "Ledger test traveller",
    recipientId: game.user.id,
    recipientName: game.user.name,
  };
  const quote = {
    version: 8,
    title: "[Migration test] Ferry fare",
    description: "Passage across the river.",
    lines: [{ kind: "actor", label: "Coins", path: "system.currency.gp", amount: 3 }],
  };
  const batchId = foundry.utils.randomID();
  const name = "[Migration test] River crossing";
  const batch = { version: 2, name, quote, recipients: [recipient] };
  const transaction = {
    snapshot: { ...quote, ...recipient, batch: { id: batchId, name } },
    status: "paid",
  };
  return { batchId, name, transaction, batch, quote };
}
export async function seed() {
  const { moduleId, publicKey, sealRecord } = await prepare();
  const { batchId, name, transaction, batch, quote } = records();
  const invoice = await sealRecord(transaction, [publicKey]);
  const invoiceBatch = await sealRecord(batch, [publicKey]);
  const entries = await foundry.documents.JournalEntry.createDocuments(
    [
      { _id: batchId, name, ownership: { default: 0 }, flags: { [moduleId]: { invoiceBatch } } },
      {
        _id: foundry.utils.randomID(),
        name: quote.title,
        ownership: { default: 0 },
        flags: { [moduleId]: { invoice } },
      },
    ],
    { keepId: true },
  );
  return entries.map((entry) => entry.id);
}
