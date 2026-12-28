import { test, expect } from "./world.js";
import { compose, history } from "./invoice.js";
import { capturePane, sizeHistoryPane } from "./history-pane.js";
import { chooseRecipient } from "./recipients.js";
import { ledger, root } from "./shared-flow.js";
import { paneBack } from "./pane-back.js";

export async function verifyGuildDetail(detail, role) {
  const sources = detail
    .locator(".invoices-history-detail-section")
    .filter({ hasText: "Express delivery" });

  await expect(sources).toContainText("Courier Guild Hall");

  const table = detail.locator(".invoices-party-allocation");

  await expect(table.locator("tbody [data-shared-actor]")).toHaveCount(5);
  await expect(table.locator("tbody [data-own]")).toHaveCount(role === "player" ? 2 : 0);
  await expect(table.locator("tfoot td")).toHaveText(["40", "20", "3", "420", "20", "40", "24"]);
  await expect(detail.locator("[data-loot-distribution]")).toContainText("Sealed receipt");
  if (role === "player") {
    await expect(detail.locator("[data-history-version]")).toHaveCount(0);
    await expect(sources.locator("[data-party-journal]")).toHaveText([
      "Guild courier delivery",
      "Deliveries",
      "Courier Guild Hall",
    ]);

    return;
  }
  await checkVersions(sources);
}

async function checkVersions(sources) {
  for (const [name, number] of [
    ["Guild courier delivery", 2],
    ["Express delivery", 1],
    ["Courier Guild Hall", 3],
  ]) {
    const link = sources.locator("dd [data-history-version]").filter({ hasText: name });

    await expect(link).toHaveAttribute("data-history-version", String(number));
    await expect(link).toContainText("v" + number);
    await link.press("Enter");

    const version = sources.page().locator('details[data-revision="' + number + '"]:visible');

    await expect(version).toHaveJSProperty("open", true);
    await (await paneBack(version)).click();
    await expect(link).toBeFocused();
  }
}

export async function verifyNarrowCard(panel, card) {
  const opener = card.locator("[data-history-roster]");

  await opener.press("Space");

  const detail = panel.locator("[data-shared-history]");

  await expect(detail.locator("[data-shared-actor]")).toHaveCount(5);
  await capturePane(panel, 320, test.info(), "detail-small");
  expect(await detail.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThan(2);
  for (const table of await detail.locator("[data-party-scroll]").all()) {
    await table.press("End");
    await expect.poll(() => table.evaluate((node) => node.scrollLeft)).toBeGreaterThan(0);
  }
  await detail.locator("[data-card-collection]").press("Enter");
  await expect(opener).toBeFocused();
  await sizeHistoryPane(panel, 320);
  await expect(card.locator("[data-term-more]")).toHaveText(["+2 more", "+2 more"]);
  await expect(card.locator('[data-side="price"]')).toContainText("40 Gold");
  await expect(card.locator('[data-side="rewards"]')).toContainText("20 Silver");
  await capturePane(panel, 320, test.info(), "history-small");
  await expect
    .poll(() => card.evaluate((node) => node.scrollWidth - node.clientWidth))
    .toBeLessThan(2);
  await sizeHistoryPane(panel, 412);
  await expect(card.locator("[data-term-more]")).toHaveText(["+1 more", "+1 more"]);
  await capturePane(panel, 412, test.info(), "history-restored");
  await expect(opener).toBeFocused();
}

export async function compareMassGrid(gm, actors) {
  const form = await compose(gm, { ...actors[0], description: "Stable and feed", amount: 3 });

  for (const actor of actors.slice(1, 3)) await chooseRecipient(form, actor.actorId, actor.payerId);
  await form.getByRole("button", { name: "Just send" }).click();
  await expect.poll(() => ledger(gm)).toHaveLength(4);

  const panel = await history(gm);
  const cards = panel.locator(".invoices-history-grid > article");

  await expect(cards).toHaveCount(2);

  const badges = panel.locator(".invoices-history-status--type");

  await expect(badges.filter({ hasText: "Mass" })).toHaveCount(1);
  await expect(badges.filter({ hasText: "Shared" })).toHaveCount(1);
  await capturePane(panel, 828, test.info(), "gm-history-mass");

  const shared = await panel.locator("article.invoices-shared-history-card").boundingBox();
  const mass = await cards.filter({ hasText: "Stable and feed" }).boundingBox();

  expect(shared.width).toBe(380);
  expect(shared.height).toBe(mass.height);
  expect(shared.y).toBe(mass.y);
  expect(shared.width).toBe(mass.width);
  expect(Math.abs(shared.x - mass.x)).toBe(396);
  await expect(
    cards.filter({ hasText: "Stable and feed" }).locator("[data-history-roster]"),
  ).toHaveText("+1");
}

export async function checkDinner(page, name, amount, percent) {
  await root(page).locator("[data-party-done]").click();

  const panel = await history(page);
  const card = panel.locator("article.invoices-shared-history-card");

  await expect(card.locator('[data-status="paid"]')).toHaveText("Paid");
  await expect(card.locator(".invoices-history-record-card__recipients")).toContainText(name);
  if (!amount) {
    await panel.locator('[name="actorId"]').selectOption({ label: name });
    await panel.locator('[name="status"]').selectOption("paid");
    await panel.locator('[name="type"]').selectOption("shared");
  }

  const share = card.locator('[data-side="price"]');

  if (amount) {
    await expect(share).toContainText(name + " paid");
    await expect(share).toContainText(amount + " Gold");
    await expect(share).toContainText(percent + "%");
  } else {
    await expect(card).toContainText(name + " passed");
    await expect(share).toHaveCount(0);
  }
  await expect(card.locator('[data-side="party"]')).toContainText("20 Gold");
  await capturePane(panel, 412, test.info(), name + "-history");
  await card.locator("[data-history-open]").first().press("Enter");

  const detail = panel.locator("[data-shared-history]");

  await expect(detail.locator("tr[data-shared-actor]")).toHaveCount(2);
  await expect(detail.locator("[data-invoice-remind]")).toHaveCount(0);
  await expect(detail.locator("[data-open-shared]")).toHaveText("View invoice");
  await expect(detail).toContainText(name + (amount ? " paid" : " passed"));
  await capturePane(panel, 412, test.info(), name + "-detail");
}

export async function checkTreasure(invoice, firstActor) {
  await invoice.locator("[data-party-done]").click();

  const panel = await history(invoice.page());
  const card = panel.locator("article.invoices-shared-history-card");

  await expect(card.locator('[data-status="accepted"]')).toHaveText("Accepted");

  const own = card.locator('[data-side="rewards"]');

  await expect(own).toContainText("received");
  await expect(own.locator("[data-term-more]")).toBeVisible();
  await expect(own).toContainText(firstActor ? "6 gp" : "4 gp");

  const party = card.locator('[data-side="party"]');

  await expect(party).toContainText("10 gp");
  await expect(party.locator("[data-term-more]")).toHaveText("+1 more");
  await capturePane(panel, 412, test.info(), "treasure-winner");

  const more = own.locator("[data-term-more]");

  await more.press("Space");

  const detail = panel.locator("[data-shared-history]");

  await expect(detail).toContainText("Jade ring");
  await expect(detail.locator("[data-loot-choice]")).toHaveCount(0);
  await expect(detail.locator("[data-open-shared]")).toHaveText("View invoice");
  await capturePane(panel, 412, test.info(), "treasure-detail");
  await detail.locator("[data-card-collection]").click();
  await expect(more).toBeFocused();
}
