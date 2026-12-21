import { passOthers } from "./helpers/shared-rolls.js";
import { test, expect } from "./helpers/world.js";
import { catalog, checkJournal, expressDelivery, silverDisplay } from "./helpers/shared-guild.js";
import { openServiceComposer, selectEntry } from "./helpers/catalog.js";
import { openManager } from "./helpers/manager.js";
import { chooseRecipient } from "./helpers/recipients.js";
import { seedActor } from "./helpers/invoice.js";
import { capture } from "./helpers/shared-reports.js";
import { createParty, send, root, click, ledger } from "./helpers/shared-flow.js";

const step = (page, key) => root(page).locator('footer [data-party-step="' + key + '"]');

async function addGuest(form, guest) {
  const card = form.locator('[data-recipient-user="' + guest.payerId + '"]');
  const search = form.locator("[data-recipient-search]");
  const hidden = !(await card.isVisible());
  if (hidden) await search.fill(await card.getAttribute("data-recipient-name"));
  await chooseRecipient(form, guest.actorId, guest.payerId);
  if (hidden) await search.clear();
}

async function start({ gm, open }, extra = []) {
  await silverDisplay(gm);
  const { actorId } = await seedActor(gm);
  const others = await createParty(gm, extra);
  const issued = await catalog(gm, actorId, others[0].actorId, others.length + 1);
  if (!extra.length) await expressDelivery(gm, issued);
  await gm.evaluate(
    async (ids) => {
      for (const id of ids)
        await game.actors.get(id).update({ "system.currency.gp": 15, "system.currency.sp": 10 });
    },
    others.slice(1).map((row) => row.actorId),
  );
  const player = await open("Payer");
  const partner = await open("Alice");
  const form = await openServiceComposer(await openManager(gm), actorId, issued.name);
  await selectEntry(form, "Place", "Courier Guild Hall");
  if (!extra.length) await selectEntry(form, "Variant", /^Express delivery/);
  for (const other of others) await addGuest(form, other);
  await form.locator('[data-delivery="shared"]').click();
  await send({ gm, form });
  for (const rev of ["1", "2"]) {
    await root(partner).locator('[data-item-change="1"]').click();
    await expect(root(partner)).toHaveAttribute("data-revision", rev);
    await expect(root(player)).toHaveAttribute("data-revision", rev);
  }
  return { journalId: issued.journalId, player, others };
}

async function checkLinks(player, gm, journalId) {
  const links = root(player).locator("[data-party-journal]");
  await expect(links).toHaveCount(3);
  await expect(links).toHaveText(["Guild courier delivery", "Deliveries", "Courier Guild Hall"]);
  await checkJournal(root(player));
  await gm.evaluate((id) => game.journal.get(id).update({ "ownership.default": 0 }), journalId);
  await player.waitForFunction(
    (id) => !game.journal.get(id)?.testUserPermission(game.user, "OBSERVER"),
    journalId,
  );
  await links.last().click();
  await expect(links).toHaveCount(2);
  await expect(root(player)).toContainText("Courier Guild Hall");
}

async function exact(page, index, amount, revision) {
  const field = root(page).locator('[data-share-amount="' + index + '"]');
  await field.fill(String(amount));
  await field.press("Enter");
  await expect(root(page)).toHaveAttribute("data-revision", String(revision));
  await expect(field).toBeFocused();
}

async function rewardStep(player, gm, others) {
  await step(player, "rewards").click();
  await exact(player, 3, 8, 5);
  await expect(root(player).locator('[data-share-amount="4"]')).toHaveValue("8");
  await expect(root(player).locator("[data-party-percent]")).toHaveText("Custom");
  await expect(step(player, "review")).toBeDisabled();
  await root(player).locator('[data-loot-choice="need"]').click();
  await expect(root(gm)).toHaveAttribute("data-revision", "6");
  await passOthers(gm, others);
  await expect(step(player, "review")).toBeEnabled();
  await expect(root(player).locator("[data-loot-item]")).toContainText("Claimed by Elin");
  await capture(player, "guild-receipt-claimed");
  await step(player, "price").click();
  await expect(root(player).locator('[data-share-amount="0"]')).toHaveValue("4");
  await step(player, "rewards").click();
  await expect(root(player).locator('[data-share-amount="3"]')).toHaveValue("8");
  await step(player, "review").click();
}

test("shared guild Service protects journal links and keeps exact amounts across steps and withdrawal", async ({
  world,
}) => {
  test.setTimeout(150000);
  const { player, journalId, others } = await start(world);
  await expect(step(player, "rewards")).toBeDisabled();
  await expect(root(player).locator('[aria-invalid="true"]')).toHaveCount(0);
  await expect(root(player).locator('[data-share-amount="0"]')).toHaveValue("5");
  await capture(player, "guild-short");
  await checkLinks(player, world.gm, journalId);
  await exact(player, 0, 4, 3);
  await expect(root(player).locator("[data-party-journal]")).toHaveCount(0);
  await expect(root(player).locator('[data-share-amount="1"]')).toHaveValue("4");
  await expect(step(player, "rewards")).toBeDisabled();
  await root(player).locator('[data-item-change="1"]').click();
  await expect(step(player, "rewards")).toBeEnabled();
  await capture(player, "guild-manual");
  await world.gm.evaluate(
    (id) => game.journal.get(id).update({ "ownership.default": 2 }),
    journalId,
  );
  await rewardStep(player, world.gm, others);
  await verifyGuild(player);
});
async function verifyGuild(player) {
  await expect(root(player).locator("thead [data-shared-actor]")).toHaveCount(5);
  await expect(root(player).locator("tbody [data-invoice-source] a")).toHaveText(["Courier seals"]);
  await verifyTotals(player);
  await capture(player, "guild-exchange");
  await capture(player, "guild-exchange-narrow", 360);
  await expect(root(player).locator(".invoices-invoice-references small")).toHaveText([
    "Service",
    "Variant",
    "Category",
    "Place",
  ]);
  const table = root(player).locator(".invoices-party-allocation__scroll");
  expect(await table.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThan(2);
  await withdrawAndCheck(player);
}

async function verifyTotals(player) {
  const images = root(player).locator("img");
  await expect
    .poll(() =>
      images.evaluateAll((nodes) =>
        nodes.filter((image) => !image.naturalWidth).map((image) => image.getAttribute("src")),
      ),
    )
    .toEqual([]);
  const totals = root(player).locator("tfoot tr");
  await expect(totals).toHaveCount(2);
  await expect(totals.first().locator("td").first()).toHaveText("44");
  await expect(totals.first().locator("td").last()).toHaveText("420");
  await expect(totals.last().locator("td").first()).toHaveText("8.8");
  await expect(totals.last().locator("td").last()).toHaveText("24");
  await expect(root(player).locator("[data-party-journal]")).toHaveCount(3);
}

async function withdrawAndCheck(player) {
  await click(player, "approve");
  await click(player, "withdrawVote");
  await expect(root(player)).toHaveAttribute("data-revision", "12");
  await expect(root(player)).toHaveAttribute("data-step", "review");
  const [{ shared }] = await ledger(player);
  expect(shared.shares.find((row) => row.actorName === "Elin").amounts).toEqual([4, 4, 1, 8, 8, 1]);
  expect(shared.votes).toEqual([]);
  expect(shared.snapshot.rewards.every((line) => !line.data)).toBe(true);
}

test("guild delivery keeps item labels and totals visible across nine Actor columns", async ({
  world,
}) => {
  test.setTimeout(150000);
  const { player, others } = await start(world, [
    ["Cas", "Jory", "BardLute", "#f1b589"],
    ["Vic", "Dain", "FighterShield", "#4cb67c"],
    ["Liv", "Fia", "WizardTome", "#89aef1"],
    ["Tess", "Edda", "PaladinHammer", "#b391dc"],
  ]);
  const panel = root(player);
  await expect(panel.locator(".invoices-invoice-references small")).toHaveText([
    "Service",
    "Category",
    "Place",
  ]);
  await panel.locator('[data-item-change="1"]').click();
  await step(player, "rewards").click();
  await panel.locator('[data-loot-choice="need"]').click();
  await expect(root(world.gm)).toHaveAttribute("data-revision", "4");
  await passOthers(world.gm, others, 5);
  await step(player, "review").click();
  await expect(panel.locator("thead [data-shared-actor]")).toHaveCount(9);
  await checkGuildColumns(player);
});

async function checkGuildColumns(player) {
  const track = root(player).locator("[data-party-scroll]");
  const labels = track.locator('tbody th[scope="row"]');
  await capture(player, "guild-first", 360);
  await expect(labels).toHaveCount(6);
  const startX = (await labels.last().boundingBox()).x;
  await track.evaluate((node) => {
    node.scrollLeft = node.scrollWidth;
  });
  expect(await track.evaluate((node) => node.scrollLeft)).toBeGreaterThan(0);
  expect((await labels.last().boundingBox()).x).toBe(startX);
  await expect(track.locator("tfoot tr")).toHaveCount(2);
  await capture(player, "guild-last", 360);
}
