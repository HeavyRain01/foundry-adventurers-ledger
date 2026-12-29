import { seedIssuedDelivery } from "./player-invoice.js";

function samples(base, other) {
  const [gold] = base.lines;
  const seal = base.lines.at(-1);
  const receipt = base.rewards.at(-1);
  const catalog = {
    ...base.catalog,
    categories: base.catalog.categories,
    place: { ...base.catalog.place, name: "North Gate" },
  };
  const snapshot = {
    ...base,
    catalog,
    lines: [gold, { ...seal, amount: 2 }],
    rewards: [receipt],
    series: null,
  };
  const custom = { ...snapshot, catalog: null };

  return [
    simpleRecord({ ...custom, ...other }, "East bridge toll", "Travel", 2, 0, "processing"),
    simpleRecord({ ...custom, ...other }, "Scout’s bounty", "Guild", 0, 8, "paid"),
    stablingRecord(custom, base.series),
    { snapshot, status: "partial", contributions: [{ amounts: [3, 1] }] },
  ];
}

function stablingRecord(custom, series) {
  const stabling = simpleRecord(custom, "Stable and feed", "Lodging", 3, 0, "paid");

  stabling.history = {
    events: [
      {
        type: "fulfilled",
        timestamp: Date.UTC(2026, 2, 11, 9, 5),
        userId: custom.recipientId,
        comment: "Stabling paid through next week.",
      },
    ],
  };
  stabling.snapshot.series = { ...series, name: "Weekly stabling" };

  return stabling;
}

function simpleRecord(base, title, category, charge, reward, status) {
  const gold = base.lines[0];

  return {
    status,
    snapshot: {
      ...base,
      title,
      category: { name: category },
      lines: charge ? [{ ...gold, amount: charge }] : [],
      rewards: reward ? [{ ...gold, amount: reward }] : [],
    },
  };
}

async function saveSamples({ records, missingGameDates, issueDates, gameDates }) {
  const root = "/modules/adventurers-ledger/scripts/infrastructure/persistence/";
  const { createVault } = await import(root + "invoice-vault.js");
  const docs = await import(root + "foundry-invoices.js");

  const [original] = await game.modules.get("adventurers-ledger").api.listInvoices();
  const captured = game.modules.get("adventurers-ledger").api.getGameTime();

  for (const [index, record] of records.entries()) {
    const timestamp = issueDates?.[index] ?? Date.UTC(2026, 2, 9 + index, 9);
    const created = { type: "created", timestamp, userId: game.user.id };

    if (!missingGameDates || index === 3) created.gameTime = gameDates?.[index] ?? captured;

    const events = [created, ...(record.history?.events ?? [])];

    if (record.status === "partial")
      events.push({
        type: "partiallyFulfilled",
        timestamp: timestamp + 300000,
        userId: record.snapshot.recipientId,
      });
    if (record.status === "partial")
      events.push({
        type: "reminder",
        timestamp: timestamp + 1800000,
        userId: game.user.id,
        description: "The dispatch is ready for collection. The balance is due at North Gate.",
      });

    const sealed = await createVault().encode({ ...record, history: { version: 1, events } });

    if (index === 3) await docs.writeInvoice(game.journal.get(original.id), sealed);
    else await docs.saveInvoice(record.snapshot.title, sealed);
  }
}

async function saveCatalogExamples() {
  const { createFoundryCatalog } = await import(
    "/modules/adventurers-ledger/scripts/infrastructure/foundry/catalog/foundry-catalog.js"
  );
  const catalog = createFoundryCatalog(() => "Catalog source");
  const entry = async (kind, name, fields = {}) => {
    const previous = catalog.list().find((row) => row.kind === kind && row.name === name);
    const error = await catalog.save({ ...previous, kind, name, ...fields }, previous);

    if (error) throw Error(error);

    const row = catalog
      .list()
      .find((candidate) => candidate.kind === kind && candidate.name === name);

    return { id: row.id, name, image: row.image };
  };
  const category = await entry("category", "Transport", { image: "icons/svg/wing.svg" });
  const service = await entry("service", "Guild courier delivery", {
    categoryId: category.id,
    parameters: [],
    terms: { source: { type: "text", text: "Send a parcel." } },
    image: "icons/environment/settlement/house-farmland-small.webp",
  });

  return {
    service,
    categories: [{ id: category.id, name: category.name }],
    place: await entry("place", "North Gate", { image: "icons/svg/castle.svg" }),
    variant: await entry("variant", "Express delivery", { serviceId: service.id, terms: {} }),
  };
}

export async function seedHistorySamples(
  gm,
  seed,
  { manyTerms = false, missingGameDates = false, issueDates, unavailableCalendar } = {},
) {
  await seedIssuedDelivery(gm, seed);

  const original = await gm.evaluate(
    async () => (await game.modules.get("adventurers-ledger").api.listInvoices())[0].snapshot,
  );

  original.catalog = { ...original.catalog, ...(await gm.evaluate(saveCatalogExamples)) };

  const other = {
    actorId: seed.actorId,
    actorName: "Jules",
    recipientId: "formerPlayer0001",
    recipientName: "Alex",
  };
  const records = samples(original, other);

  if (manyTerms) expandSampleTerms(records.at(-1).snapshot);

  const gameDates = {};

  if (unavailableCalendar) {
    const captured = await gm.evaluate(() =>
      game.modules.get("adventurers-ledger").api.getGameTime(),
    );

    gameDates[3] = { ...captured, calendarId: "retired", calendarLabel: "Retired calendar" };
  }
  await gm.evaluate(saveSamples, { records, missingGameDates, issueDates, gameDates });
}

async function dismissHistoryNotices(gm) {
  // The 24 copies queue fulfillment notices over the layout menu in batches.
  const notices = gm
    .locator("#notifications .notification.info")
    .filter({ hasText: "Transaction for Mira: Fulfilled." });

  await gm.addLocatorHandler(
    notices.first(),
    () => notices.evaluateAll((items) => items.forEach((item) => item.click())),
    { noWaitAfter: true },
  );
}

export async function seedLongHistory(gm, seed) {
  await seedHistorySamples(gm, seed);
  await dismissHistoryNotices(gm);
  await gm.evaluate(async (payerId) => {
    const { createVault } = await import(
      "/modules/adventurers-ledger/scripts/infrastructure/persistence/invoice-vault.js"
    );
    const { INVOICE_FLAG } = await import(
      "/modules/adventurers-ledger/scripts/infrastructure/persistence/journals/journal-records-core.js"
    );
    const records = await game.modules.get("adventurers-ledger").api.listInvoices();
    const { id, ...paid } = records.find(
      (row) => row.snapshot.recipientId === payerId && row.status === "paid",
    );
    const original = game.journal.get(id).toObject();

    delete original._id;
    original.flags["adventurers-ledger"][INVOICE_FLAG] = await createVault().encode({
      ...paid,
      snapshot: { ...paid.snapshot, series: null },
    });

    const copies = Array.from({ length: 24 }, () => structuredClone(original));

    await foundry.documents.JournalEntry.createDocuments(copies);
  }, seed.payerId);
}

function expandSampleTerms(snapshot) {
  for (const side of ["lines", "rewards"]) {
    const source = snapshot[side].at(-1);

    snapshot[side].push(
      ...Array.from({ length: 13 }, (_, i) => ({
        ...source,
        amount: i + 1,
        label: "Parcel " + (i + 1),
      })),
    );
  }
}

export async function saveOccurrence({ invoice, invoiceId }) {
  const { writeInvoice, saveInvoice } = await import(
    "/modules/adventurers-ledger/scripts/infrastructure/persistence/foundry-invoices.js"
  );
  const { createVault } = await import(
    "/modules/adventurers-ledger/scripts/infrastructure/persistence/invoice-vault.js"
  );
  const sealed = await createVault().encode(invoice);

  if (invoiceId) await writeInvoice(game.journal.get(invoiceId), sealed);
  else await saveInvoice(invoice.snapshot.title, sealed);
}
