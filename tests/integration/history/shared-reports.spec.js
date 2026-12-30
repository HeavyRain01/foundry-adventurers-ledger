import { checkJournal } from "../helpers/shared-guild.js";
import { compareMassGrid, verifyNarrowCard, verifyGuildDetail } from "../helpers/shared-history.js";
import { test, expect } from "../helpers/world.js";
import { mixedDelivery } from "./shared-exchange.js";
import { history } from "../helpers/invoice.js";
import { capturePane } from "../helpers/history-pane.js";
import { root } from "../helpers/shared-flow.js";
import { chooseDisplay, viewStatistics } from "../helpers/conversion.js";
import { captureStatistics } from "../helpers/statistics.js";

async function verifyExchange(card, personal) {
  const roster = card.locator(".invoices-history-record-card__recipients");

  await expect(roster.locator("img")).toHaveCount(2);
  await expect(roster).toContainText("Elin");
  await expect(roster).toContainText(personal ? "Aldren" : "Mira");
  await expect(roster.locator("[data-history-roster]")).toHaveCount(personal ? 0 : 1);
  if (personal) await expect(card).not.toContainText("Mira");
  else await expect(roster).toContainText("+3");

  const price = card.locator('[data-side="price"]');
  const rewards = card.locator('[data-side="rewards"]');

  await expect(price).toContainText(personal ? /13 Gold/ : /40 Gold/);
  await expect(price).toContainText(personal ? /8 Silver/ : /20 Silver/);
  await expect(rewards).toContainText(personal ? /8 Silver/ : /20 Silver/);
  await expect(rewards).toContainText(personal ? /16 Copper/ : /40 Copper/);
  await expect(card.locator("[data-term-more]")).toHaveText(["+1 more", "+1 more"]);
  await expect(card.locator("invoices-term-strip img")).toHaveCount(4);
  await expect(card).not.toContainText("Courier seals");
  await expect(card).not.toContainText("Sealed receipt");
}

async function verifyReceipt(panel, role, opener) {
  await opener.press(role === "gm" ? "Enter" : "Space");

  const detail = panel.locator("[data-shared-history]");

  await expect(detail).toHaveAttribute("data-shared-history", "paid");
  await expect(detail.locator("h2")).toBeFocused();
  await expect(root(panel.page())).toHaveCount(0);
  await expect(detail.locator("[data-invoice-remind]")).toHaveCount(0);
  await expect(detail.locator("[data-open-shared]")).toHaveCount(role === "player" ? 1 : 0);
  await expect(detail.locator("[data-copy-transaction]")).toHaveCount(role === "gm" ? 1 : 0);
  if (role === "gm") await capturePane(panel, 828, test.info(), "gm-exchange");
  await verifyGuildDetail(detail, role);
  await expect(detail).toContainText("Settled automatically");
  await expect(detail).toContainText("Courier seals");
  await expect(detail).toContainText("Sealed receipt");
  await capturePane(panel, 594, test.info(), role + "-receipt");
  if (role === "player") await checkJournal(detail);
  if (role === "gm") {
    await detail.locator(".invoices-settlement-history summary").click();
    await expect(detail.locator("details section")).toHaveCount(5);
    await capturePane(panel, 828, test.info(), "gm-transfers");
  }
  await capturePane(panel, 412, test.info(), role + "-narrow");
  await detail.locator("[data-card-collection]").click();
  await expect(opener).toBeFocused();
}

async function checkHistory(page, role, actors) {
  const panel = await history(page);
  const card = panel.locator("article.invoices-shared-history-card");

  await panel.locator('[name="type"]').selectOption("shared");
  await expect(card).toHaveCount(1);

  const personal = role === "player";
  const summary = personal ? "Your share · 2 of 5 Actors" : "Party total · 5 of 5 Actors paid";

  await expect(card).toContainText(summary);
  await capturePane(panel, personal ? 412 : 828, test.info(), role + "-history");
  await verifyExchange(card, personal);

  const more = card.locator(personal ? '[data-term-more="rewards"]' : '[data-term-more="price"]');

  await more.focus();
  await expect(more).toHaveCSS("outline-color", "rgb(246, 200, 117)");
  if (!personal) await capturePane(panel, 412, test.info(), "gm-history-focus");
  await verifyReceipt(panel, role, more);
  if (!personal) await panel.locator('[name="recipientId"]').selectOption(actors[0].payerId);
  else await expect(panel.locator('[name="actorId"] option')).not.toContainText(["Mira"]);
  await panel.locator('[name="actorId"]').selectOption(actors[2].actorId);
  await expect(card).toHaveCount(1);
  await expect(card).toContainText(summary);
  await verifyExchange(card, personal);
  if (!personal) await verifyNarrowCard(panel, card);
}

async function shot(view, name) {
  await expect(view.locator("[data-filter-count]")).toHaveText("1 matching transaction");

  const path = test.info().outputPath(name + ".png");

  await captureStatistics(view, path);
  await test.info().attach(name, { path, contentType: "image/png" });
}

async function grouped(view) {
  for (const key of ["group", "pieGroup"]) {
    const field = view.locator('[data-stat="' + key + '"]');

    await field.selectOption("actor");
    await expect(field).toHaveValue("actor");
  }
}

async function checkTotals(view, amounts) {
  const totals = view.locator(".invoices-tender-totals li");

  await expect
    .poll(async () => (await totals.allInnerTexts()).map((line) => line.trim()).sort())
    .toEqual([...amounts].sort());
}

async function allTenders(view, role) {
  await view.locator("[data-tender-toggle]").click();
  await view.locator("[data-tender-reset] button").click();
  await expect(view.locator("[data-tender-toggle]")).toHaveText("All tenders");
  await expect(view.locator(".invoices-payment-timeline header p")).toHaveText("Gold");
  await expect(view.locator(".invoices-category-share > p")).toHaveText("Gold");
  await expect(view.locator(".invoices-payment-breakdown > p")).toContainText("Gold");
  await expect(view.locator(".invoices-payment-timeline li span").last()).toHaveText(
    role === "gm" ? "40" : "13",
  );
  await shot(view, role + "-all");
}

async function reportTender(view, name, item, count) {
  await view.locator("[data-tender-toggle]").click();

  const menu = view.locator("[data-tender-menu]");

  await menu.locator("[data-select-tender]").filter({ hasText: item }).click();
  await expect(view.locator(".invoices-payment-timeline header p")).toContainText(item);
  await expect(view.locator(".invoices-payment-breakdown li")).toHaveCount(count);

  const bars = await view
    .locator(".invoices-payment-breakdown__track i")
    .evaluateAll((nodes) => nodes.map((node) => node.style.backgroundColor));
  const swatches = await view.locator(".invoices-category-share li").evaluateAll((nodes) =>
    nodes.map((node) => {
      const style = document.createElement("span").style;

      style.color = node.style.getPropertyValue("--category-color");

      return style.color;
    }),
  );

  expect(new Set(bars).size).toBe(count);
  expect(swatches).toEqual(bars);
  await shot(view, name);
}

async function checkStatistics(page, role) {
  const gm = role === "gm";
  const width = gm ? 828 : 412;
  const view = await viewStatistics(page, width);

  await expect(view.locator(".invoices-payment-timeline header p")).toHaveText("Silver");
  await expect.poll(async () => Math.round((await view.boundingBox()).width)).toBe(width);
  await shot(view, role + "-default");
  await grouped(view);
  await checkTotals(
    view,
    gm ? ["420 Silver", "3 Courier seals"] : ["138 Silver", "1 Courier seals"],
  );
  await reportTender(view, role + "-converted", "Silver", gm ? 5 : 2);
  await chooseDisplay(view, "Separate currencies");
  await checkTotals(
    view,
    gm ? ["40 Gold", "20 Silver", "3 Courier seals"] : ["13 Gold", "8 Silver", "1 Courier seals"],
  );
  await reportTender(view, role + "-payments", "Gold", gm ? 5 : 2);
  await allTenders(view, role);
  await reportTender(view, role + "-seals", "Courier seals", gm ? 2 : 1);
  await checkRewards(view, role);

  return view;
}

async function checkRewards(view, role) {
  const gm = role === "gm";

  await view.locator('[data-stat="mode"][value="rewards"]').check();
  await checkTotals(
    view,
    gm
      ? ["20 Silver", "40 Copper", "1 Sealed receipt"]
      : ["8 Silver", "16 Copper", "1 Sealed receipt"],
  );
  await reportTender(view, role + "-rewards", "Silver", gm ? 5 : 2);
  await reportTender(view, role + "-item", "Sealed receipt", 1);
  await expect(view.locator(".invoices-payment-breakdown li")).toContainText(["Aldren"]);
}

async function filters(view, actors) {
  await view.locator('[data-stat="user"]').selectOption(actors[0].payerId);
  await checkTotals(view, ["8 Silver", "16 Copper", "1 Sealed receipt"]);
  await view.locator('[data-stat="actor"]').selectOption(actors[2].actorId);
  await checkTotals(view, ["4 Silver", "8 Copper", "1 Sealed receipt"]);
  await shot(view, "gm-aldren");
  await view.locator('[data-stat="mode"][value="payments"]').check();
  await checkTotals(view, ["9 Gold", "4 Silver"]);
  await expect(view.locator("[data-filter-count]")).toHaveText("1 matching transaction");
}

test("one guild exchange reports five Actors, two owners and both sides of silver once", async ({
  world,
}) => {
  test.setTimeout(180000);

  const { gm, player, actors } = await mixedDelivery(world);

  await checkHistory(gm, "gm", actors);
  await checkHistory(player, "player", actors);

  const view = await checkStatistics(gm, "gm");

  await checkStatistics(player, "player");
  await filters(view, actors);
  await compareMassGrid(gm, actors);
});
