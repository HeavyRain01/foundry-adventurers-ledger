import { captureHistory, checkRestoreActions, expandHistory } from "./helpers/revision-actions.js";
import { openManager } from "./helpers/manager.js";
import { catalogRecord } from "./helpers/service-list.js";
import { expect, test } from "./helpers/world.js";

function versionCount(gm, id) {
  return gm.evaluate(
    (id) =>
      JSON.parse(game.journal.get(id).getFlag("adventurers-ledger", "entityVersions")).record
        .length,
    id,
  );
}

async function openService(gm, seed) {
  const id = await catalogRecord(gm, {
    kind: "service",
    name: "Courier",
    parameters: [],
    terms: {
      source: { type: "text", text: "Delivery" },
      price: [{ tender: '["actor","system.currency.gp",null,null]', amount: 1 }],
    },
  });
  if (seed) await seed(gm, id);
  const ledger = await openManager(gm);
  await ledger.getByRole("button", { name: "Services", exact: true }).click();
  await ledger.getByRole("button", { name: /^Courier \(/ }).click();
  return { ledger, id };
}

test("Service version history restores a draft and saves a new revision", async ({
  world,
}, info) => {
  const { gm } = world;
  const { ledger, id } = await openService(gm);
  const edit = ledger.locator(".invoices-detail-heading [data-catalog-edit-inline]");
  const price = ledger.locator('[data-catalog-prices] [data-currency-label="gp"]');
  const save = ledger.getByRole("button", { name: "Save changes", exact: true });
  for (const amount of ["2", "3", "4"]) {
    await edit.click();
    await price.fill(amount);
    await save.click();
    await expect(edit).toBeVisible();
  }
  await expandHistory(ledger, info);
  await checkRestoreActions(ledger, info);
  const first = ledger.locator('[data-revision="1"]');
  await first.locator("summary").first().click();
  await first.locator("[data-restore-version]").click();
  await first.locator("[data-open-version]").click();
  await expect(price).toHaveValue("2");
  expect(await versionCount(gm, id)).toBe(3);
  await save.click();
  await expandHistory(ledger);
  await expect(ledger.locator('[data-revision="4"]')).toBeVisible();
  expect(await versionCount(gm, id)).toBe(4);
  await captureHistory(ledger, info);
});

test("Description changes render safe formatted before and after values", async ({
  world,
}, info) => {
  const { ledger } = await openService(world.gm, seedDescriptions);
  const history = await expandHistory(ledger);
  const current = history.locator('[data-revision="2"]');
  await current.locator("summary").click();
  await expect(current.locator("strong").filter({ hasText: "North Gate" })).toHaveCount(2);
  await expect(current.locator("[data-revision-reference]")).toHaveText("Travel");
  await expect(current.locator("tr:has([data-revision-reference]) td")).toHaveText([
    "None",
    "Travel",
  ]);
  await expect(current.locator("li")).toHaveText("Present receipt");
  await expect(current.locator("script,[onclick]")).toHaveCount(0);
  await expect(history).not.toContainText(/View full version|<strong>/);
  await captureHistory(ledger, info);
});

async function seedDescriptions(gm, id) {
  const categoryId = await catalogRecord(gm, { kind: "category", name: "Travel" });
  await gm.evaluate(
    async ({ id, categoryId }) => {
      const doc = game.journal.get(id);
      const record = ["", "<ul><li>Present receipt</li></ul>"].map((extra, index) => ({
        number: index + 1,
        author: game.user.id,
        timestamp: Date.now(),
        fields: {
          ...(index && { categoryId }),
          terms: {
            source: {
              type: "text",
              format: "html",
              text: '<p>Deliver to <strong onclick="bad()">North Gate</strong></p>' + extra,
            },
          },
        },
      }));
      await doc.setFlag("adventurers-ledger", "entityVersions", JSON.stringify({ record }));
    },
    { id, categoryId },
  );
}

test("Price and reward diffs resolve Compendium items and keep formulas readable", async ({
  world,
}, info) => {
  let itemName;
  const { ledger } = await openService(world.gm, async (gm, id) => {
    itemName = await seedItemChanges(gm, id);
  });
  await expandHistory(ledger);
  await ledger.locator('[data-revision="2"] > summary').click();
  const changes = ledger.locator('[data-revision="2"] .invoices-revision-comparison tbody tr');
  await expect(changes).toHaveCount(4);
  const headings = ledger.locator('[data-revision="2"] thead th');
  await expect(headings).toHaveText(["Field", "Before", "After"]);
  await expect(changes.locator(".invoices-revision-comparison__preview")).toHaveCount(2);
  await expect(changes.nth(1).locator("img")).toHaveCount(2);
  await expect(changes.nth(1)).toContainText("@Rollerz gp");
  await expect(changes.last()).toContainText("1 Unavailable");
  await expect(changes.last()).toContainText("1 Receipt · Unavailable");
  const links = changes.locator("a[data-term-source]");
  await expect(links).toHaveCount(2);
  await expect(links.first()).toContainText(itemName);
  await expect(links.last()).toContainText("2 " + itemName);
  await expect(links.locator("img")).toHaveCount(2);
  await expect(ledger.locator(".invoices-revision-history")).not.toContainText(
    /Compendium\.|Item\./,
  );
  await captureHistory(ledger, info);
  await links.first().click();
  await expect(world.gm.locator(".item.sheet:visible").first()).toBeVisible();
});

async function seedItemChanges(gm, id) {
  return gm.evaluate(async (id) => {
    const pack = game.packs.find((row) => row.documentName === "Item" && row.visible);
    const item = await pack.getDocument((await pack.getIndex()).contents[0]._id);
    const doc = game.journal.get(id);
    const tender = '["actor","system.currency.gp",null,null]';
    const charge = {
      item: { match: { type: "source", value: item.uuid }, label: item.name },
      amount: 1,
    };
    const record = [1, 2].map((number) => ({
      number,
      author: game.user.id,
      timestamp: Date.now(),
      fields: {
        image: number === 1 ? "icons/svg/book.svg" : "icons/svg/item-bag.svg",
        terms: {
          price: [number === 1 ? { tender, amount: 5 } : { tender, parameter: "Rollerz" }, charge],
          rewards: [
            { uuid: item.uuid, amount: number },
            { uuid: "Item.missing000000000", amount: 1, ...(number === 2 && { label: "Receipt" }) },
          ],
        },
      },
    }));
    await doc.setFlag("adventurers-ledger", "entityVersions", JSON.stringify({ record }));
    return item.name;
  }, id);
}

test("Long Service descriptions save compact edits and reopen the original draft", async ({
  world,
}) => {
  const { gm } = world;
  const { ledger, id } = await openService(gm);
  const edit = ledger.locator(".invoices-detail-heading [data-catalog-edit-inline]");
  const editor = ledger.locator("[data-invoice-description] [contenteditable=true]").first();
  const passage = "Deliver the parcel. ".repeat(120);
  for (const gate of ["North", "South"]) {
    await edit.click();
    await editor.fill(passage + gate);
    await ledger.getByRole("button", { name: "Save changes", exact: true }).click();
    await expect(edit).toBeVisible();
  }
  await checkPatchSize(gm, id);
  await expandHistory(ledger);
  await ledger.locator('[data-revision="2"] > summary').click();
  const cells = ledger.locator('[data-revision="2"] td [data-description-format]');
  await expect(cells).toHaveText([passage + "North", passage + "South"]);
  const first = ledger.locator('[data-revision="1"]');
  await first.locator("summary").click();
  await first.locator("[data-restore-version]").click();
  await first.locator("[data-open-version]").click();
  await expect(editor).toHaveText(passage + "North");
});

async function checkPatchSize(gm, id) {
  const patch = await gm.evaluate(
    (id) =>
      JSON.parse(game.journal.get(id).getFlag("adventurers-ledger", "entityVersions")).record.at(-1)
        .patch,
    id,
  );
  expect(JSON.stringify(patch).length).toBeLessThan(200);
}
