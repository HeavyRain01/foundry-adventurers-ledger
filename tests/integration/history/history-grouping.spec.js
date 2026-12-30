import { verifyCategoryBadge } from "../helpers/category-grid.js";
import { capturePane } from "../helpers/history-pane.js";
import { seedHistorySamples } from "../helpers/history-records.js";
import { seedActor, history } from "../helpers/invoice.js";
import { expect, test } from "../helpers/world.js";

async function checkGroupingStyle(panel, value) {
  const group = panel.getByLabel("Group by");
  const caption = panel.locator(".invoices-grouping-choices");

  await expect(caption).toHaveText("Group by · " + value);

  const reference = panel.locator(value === "None" ? "select[name=actorId]" : "select[name=clock]");

  for (const property of ["paddingInlineStart", "backgroundColor", "borderTopColor"]) {
    const expected = await reference.evaluate(
      (select, key) => getComputedStyle(select)[key],
      property,
    );

    await expect
      .poll(() => group.evaluate((select, key) => getComputedStyle(select)[key], property))
      .toBe(expected);
  }
  await expect(caption).toHaveCSS(
    "color",
    await reference.evaluate((select) => getComputedStyle(select).color),
  );
  await expect(caption).toHaveJSProperty(
    "scrollWidth",
    await caption.evaluate((node) => node.clientWidth),
  );
  await expect(group.locator("option:checked")).toHaveText(value);
}

async function checkGroups(panel, width, info, titles) {
  const group = panel.getByLabel("Group by");
  const clock = panel.getByLabel("Sort by");
  const cards = panel.locator("[data-history-open]");
  const periods = panel.locator(".invoices-history-period");

  await expect(group).toHaveValue("day");
  await expect(cards).toHaveText(titles);
  await checkOrder(panel, width, info, titles);
  await group.focus();
  await expect(periods).toHaveCount(1);
  await expect(periods).not.toContainText("Calendar unavailable");
  await expect(group).toBeFocused();
  await checkGameUnits(panel, width, info);
  await clock.selectOption("real");
  await expect(periods).toHaveCount(titles.length);
  await expect(cards).toHaveText(titles);
  await capturePane(panel, width, info, "real-day-" + width);
  await group.selectOption("week");
  await expect(periods).toHaveText([
    "2–8 Mar 2026 1 record",
    "23 Feb – 1 Mar 2026 " + (width === 828 ? "3 records" : "1 record"),
  ]);
  await capturePane(panel, width, info, "real-week-" + width);
  await group.selectOption("month");
  await expect(periods).toHaveText(
    width === 828 ? ["March 2026 2 records", "February 2026 2 records"] : ["March 2026 2 records"],
  );
  await capturePane(panel, width, info, "real-month-" + width);
  await checkFiltered(panel, titles);
}

async function checkOrder(panel, width, info, titles) {
  const button = panel.locator("[data-history-order]");
  const cards = panel.locator("[data-history-open]");
  const periods = panel.locator(".invoices-history-period");

  await expect(button).toHaveAccessibleName("Newest first");
  await expect(button).toHaveAttribute("title", "Newest first");
  await button.press("Space");
  await expect(button).toBeFocused();
  await expect(button).toHaveAccessibleName("Oldest first");
  await expect(button).toHaveAttribute("title", "Oldest first");
  await expect(cards).toHaveText([...titles].reverse());
  await panel.getByLabel("Sort by").selectOption("real");
  await expect(periods).toHaveCount(titles.length);
  await expect(cards).toHaveText([...titles].reverse());
  await capturePane(panel, width, info, "oldest-day-" + width);
  await panel.getByLabel("Group by").selectOption("none");
  await expect(periods).toHaveCount(0);
  await checkGroupingStyle(panel, "None");
  await expect(cards).toHaveText([...titles].reverse());
  await button.click();
  await expect(cards).toHaveText(titles);
  await panel.getByLabel("Sort by").selectOption("game");
  await expect(cards).toHaveText(titles);
  await button.press("Enter");
  await expect(cards).toHaveText([...titles].reverse());
  await expect(periods).toHaveCount(0);
  await capturePane(panel, width, info, "game-ungrouped-oldest-" + width);
  await button.press("Enter");
  await panel.getByLabel("Group by").selectOption("day");
}

async function checkListLayout(panel, width) {
  const body = panel.locator(".invoices-history");
  const origin = await body.boundingBox();
  const bounds = async (selector) => {
    const box = await body.locator(selector).first().boundingBox();

    return [box.x - origin.x, box.y - origin.y, box.width, box.height].map(Math.round);
  };
  const wide = width === 828;

  expect(await bounds("[data-grid-row]")).toEqual([0, 0, width, 48]);
  expect(await bounds(".invoices-filter-block")).toEqual(
    wide ? [16, 56, 786, 170] : [16, 56, 380, 200],
  );
  expect(await bounds("[data-history-order]")).toEqual(
    wide ? [320, 120, 40, 40] : [168, 168, 40, 40],
  );

  const card = body.locator(".invoices-history-record-card").first();

  await verifyCategoryBadge(card);
  expect((await bounds(".invoices-history-record-card")).slice(0, 3)).toEqual(
    wide ? [24, 282, 380] : [16, 312, 380],
  );
  await expect(card.locator(".invoices-history-issue-dates > span:visible")).toHaveCount(2);

  const stabling = body.locator("article").filter({ hasText: "Stable and feed" });

  await expect(stabling.locator(".invoices-history-card-terms h4:visible")).toHaveText(["Price"]);

  const previews = body.locator(".invoices-history-card-terms [data-side]:visible");

  for (const preview of await previews.all()) {
    await expect(preview.locator("h4")).toHaveCSS("text-align", "start");

    const entry = preview.locator("invoices-term-strip > span:visible").first();

    expect((await entry.boundingBox()).x).toBeCloseTo((await preview.boundingBox()).x, 0);
  }
}

async function checkGameUnits(panel, width, info) {
  const group = panel.getByLabel("Group by");
  const heading = panel.locator(".invoices-history-period > span:first-child");

  await checkGroupingStyle(panel, "Day");
  await capturePane(panel, width, info, "game-day-" + width);
  await checkListLayout(panel, width);
  await group.selectOption("month");
  await expect(heading).toHaveText("January");
  await checkGroupingStyle(panel, "Month");
  await capturePane(panel, width, info, "game-month-" + width);
  await group.selectOption("week");
  await expect(heading).toHaveText(/–/);
  await checkGroupingStyle(panel, "Week");
  await capturePane(panel, width, info, "game-week-" + width);
  await group.selectOption("day");
  await expect(heading).toHaveText("1 Jan");
}

async function checkFiltered(panel, titles) {
  const group = panel.getByLabel("Group by");
  const cards = panel.locator("[data-history-open]");
  const periods = panel.locator(".invoices-history-period");

  await panel.getByLabel("Status", { exact: true }).selectOption("paid");
  await expect(cards).toHaveText(["Stable and feed"]);
  await expect(periods).toHaveText(["March 2026 1 record"]);
  await cards.first().click();
  await panel.locator("[data-card-collection]").click();
  await expect(group).toHaveValue("month");
  await group.selectOption("none");
  await expect(periods).toHaveCount(0);
  await panel.getByLabel("Status", { exact: true }).selectOption("");
  await expect(cards).toHaveText(titles);
}

test("History groups visible issue dates independently for both roles", async ({ world }, info) => {
  const seed = await seedActor(world.gm, { shared: true });
  const payer = await world.open("Payer");

  await seedHistorySamples(world.gm, seed, {
    issueDates: await world.gm.evaluate(() =>
      [-1, 0, 1, 3].map((day) => new Date(2026, 2, day, 10).getTime()),
    ),
  });

  const shared = ["Guild courier delivery", "Stable and feed"];

  await checkGroups(await history(world.gm), 828, info, [
    ...shared,
    "Scout’s bounty",
    "East bridge toll",
  ]);
  await checkGroups(await history(payer), 412, info, shared);
});

test("An unavailable saved calendar keeps its cards last without changing visibility", async ({
  world,
}, info) => {
  const seed = await seedActor(world.gm, { shared: true });

  await seedHistorySamples(world.gm, seed, { unavailableCalendar: true });

  const panel = await history(world.gm);
  const grouping = panel.getByLabel("Group by");
  const cards = panel.locator("[data-history-open]");

  await expect(cards).toHaveCount(4);

  const resolved = ["Stable and feed", "Scout’s bounty", "East bridge toll"];
  const unavailable = "Guild courier delivery";

  await expect(cards).toHaveText([...resolved, unavailable]);
  await panel.getByRole("button", { name: "Newest first" }).click();
  await expect(panel.locator(".invoices-history-period")).toHaveText([
    /1 Jan · .+ 3 records/,
    "Calendar unavailable 1 record",
  ]);
  await expect(cards).toHaveText([...resolved.toReversed(), unavailable]);
  await capturePane(panel, 828, info, "mixed-calendars");
  await panel.getByRole("button", { name: "Oldest first" }).click();
  await grouping.selectOption("none");
  await expect(cards).toHaveText([unavailable, ...resolved]);
});
