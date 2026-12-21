import { expect } from "./world.js";
import { catalogRecord } from "./service-list.js";
const currency = (unit) => JSON.stringify(["actor", "system.currency." + unit, null, null]);

async function createSeals(gm, ids) {
  const source = await gm.evaluate(async ([elin, mira]) => {
    const item = await foundry.documents.Item.create({
      name: "Courier seals",
      type: "loot",
      img: "icons/sundries/scrolls/scroll-bound-sealed-gold-red.webp",
      system: { quantity: 1 },
      ownership: { default: 2 },
    });
    await game.actors.get(mira).update({ "system.currency.gp": 15, "system.currency.sp": 10 });
    for (const [id, quantity] of [
      [elin, 1],
      [mira, 2],
    ]) {
      await game.actors.get(id).createEmbeddedDocuments("Item", [
        {
          name: item.name,
          type: item.type,
          img: item.img,
          system: { quantity },
          flags: { core: { sourceId: item.uuid } },
        },
      ]);
    }
    return { label: item.name, uuid: item.uuid, img: item.img };
  }, ids);
  return sealPrice(source);
}

function sealPrice({ label, uuid, img }) {
  const match = { type: "source", value: uuid };
  return { item: { kind: "item", path: "system.quantity", label, match }, amount: 3, img };
}

function createSources(gm, actorId) {
  return gm.evaluate(async (id) => {
    await game.actors.get(id).update({
      name: "Elin",
      img: "systems/dnd5e/tokens/heroes/BardLute.webp",
      "system.currency.gp": 5,
      "system.currency.sp": 10,
    });
    const journal = await foundry.documents.JournalEntry.create({
      name: "Guild rules",
      ownership: { default: 2 },
      pages: [
        { name: "Guild fees", type: "text", text: { content: "Each delivery needs a receipt." } },
      ],
    });
    const item = await foundry.documents.Item.create({
      name: "Sealed receipt",
      type: "loot",
      img: "icons/sundries/scrolls/scroll-bound-red-tan.webp",
      system: { quantity: 1 },
      ownership: { default: 0 },
    });
    return { journalId: journal.id, uuid: item.uuid };
  }, actorId);
}

export async function catalog(gm, actorId, mira, count = 5) {
  const item = await createSeals(gm, [actorId, mira]);
  const { journalId, uuid } = await createSources(gm, actorId);
  const categoryId = await catalogRecord(gm, {
    kind: "category",
    name: "Deliveries",
    image: "icons/svg/book.svg",
    journalId,
    color: "#6c78a7",
  });
  const placeId = await catalogRecord(gm, {
    kind: "place",
    name: "Courier Guild Hall",
    image: "icons/svg/house.svg",
    journalId,
  });
  const name = "Guild courier delivery";
  const serviceId = await catalogRecord(gm, {
    kind: "service",
    image: "icons/svg/item-bag.svg",
    name,
    journalId,
    categoryId,
    parameters: [],
    terms: terms(uuid, item, count),
  });
  await catalogRecord(gm, { kind: "attachment", name, placeId, serviceId, terms: {} });
  return { journalId, name, serviceId, placeId, categoryId };
}

export async function expressDelivery(gm, { serviceId, placeId, categoryId }) {
  const variant = await catalogRecord(gm, {
    kind: "variant",
    name: "Express delivery",
    serviceId,
    terms: {},
  });
  await gm.evaluate(
    async (ids) => {
      for (const [id, number] of ids) {
        const doc = game.journal.get(id);
        const fields = doc.getFlag("adventurers-ledger", "catalogEntry");
        const record = Array.from({ length: number }, (_, i) => ({
          number: i + 1,
          author: game.user.id,
          timestamp: Date.now() - number + i,
          fields: i + 1 === number ? fields : { ...fields, name: "Earlier " + fields.name },
        }));
        await doc.setFlag("adventurers-ledger", "entityVersions", { record });
      }
    },
    [
      [serviceId, 2],
      [variant, 1],
      [placeId, 3],
      [categoryId, 1],
    ],
  );
}

function terms(uuid, item, count) {
  return {
    source: { type: "text", text: `Express delivery · Three parcels · ${count} Actors` },
    price: [{ tender: currency("gp"), amount: 40 }, { tender: currency("sp"), amount: 20 }, item],
    rewards: [
      { tenderId: currency("sp"), amount: 20 },
      { tenderId: currency("cp"), amount: 40 },
      { uuid, amount: 1 },
    ],
  };
}

export async function silverDisplay(gm) {
  const reporting = {
    reference: currency("sp"),
    display: currency("sp"),
    rates: { [currency("sp")]: "1", [currency("gp")]: "10", [currency("cp")]: "1/10" },
  };
  await gm.evaluate((rates) => {
    const current = game.settings.get("adventurers-ledger", "paymentCurrencies");
    return game.settings.set("adventurers-ledger", "paymentCurrencies", {
      ...current,
      reporting: rates,
    });
  }, reporting);
}

export async function checkJournal(detail) {
  const player = detail.page();
  const link = detail.locator("[data-party-journal]").first();
  const journalId = await link.getAttribute("data-party-journal");
  await link.press("Enter");
  await expect
    .poll(() => player.evaluate((id) => game.journal.get(id).sheet.rendered, journalId))
    .toBe(true);
  const sheet = await player.evaluate((id) => game.journal.get(id).sheet.element.id, journalId);
  await player
    .locator('[id="' + sheet + '"]')
    .getByRole("button", { name: "Close Window" })
    .press("Enter");
  await expect(link).toBeFocused();
}
