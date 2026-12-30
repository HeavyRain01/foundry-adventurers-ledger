import { saveOccurrence } from "../helpers/history-records.js";
import { expect, test } from "../helpers/world.js";
import { seedActor, history } from "../helpers/invoice.js";
import { seedIssuedDelivery } from "../helpers/player-invoice.js";
import { checkScheduleFilters, checkGroupedRecipients } from "../helpers/schedule-grid.js";
import { openManager, paneBack } from "../helpers/manager.js";
import { capturePane } from "../helpers/history-pane.js";

async function saveExamples({ actorId, payerId, bystanderId, quote, moreRecipients }) {
  const { createVault } = await import(
    "/modules/adventurers-ledger/scripts/infrastructure/persistence/invoice-vault.js"
  );
  const { issuanceRecords } = await import(
    "/modules/adventurers-ledger/scripts/infrastructure/persistence/foundry-issuance.js"
  );
  const records = issuanceRecords(createVault());
  const base = { version: 2, quote, days: 7 };
  const pairs = [
    { actorId, recipientId: payerId, actorName: "Mira", recipientName: "Payer" },
    { actorId, recipientId: bystanderId, actorName: "Mira", recipientName: "Bystander" },
  ];

  if (moreRecipients) {
    const actor = await foundry.documents.Actor.create({ name: "Triss", type: "character" });

    await records.create("series", { ...base, recipients: pairs.slice(0, 1), name: "Solo permit" });
    pairs.push(...pairs.map((pair) => ({ ...pair, actorId: actor.id, actorName: actor.name })));
  }

  const series = await records.create("series", {
    ...base,
    recipients: pairs,
    name: "Weekly caravan permits",
  });

  return { seriesId: series.id, userId: game.user.id, pairs };
}

function occurrence({ quote, seriesId, userId }, day) {
  const snapshot = {
    ...quote,
    series: {
      id: seriesId,
      name: "Weekly caravan permits",
      occurrence: String(day),
      schedule: {
        days: 7,
        issued: day + " Mar",
        occurrenceTime: day + " Mar",
        planned: day + 7 + " Mar",
      },
    },
  };
  const partial = day === 18;
  const events = [{ type: "created", timestamp: Date.UTC(2026, 2, day, 9), userId }];

  return {
    snapshot,
    status: partial ? "partial" : "paid",
    history: { version: 1, events },
    contributions: [
      {
        amounts: partial ? [4, 1] : [6, 2],
      },
    ],
  };
}

async function exampleQuote() {
  const [base] = await game.modules.get("adventurers-ledger").api.listInvoices();
  const quote = {
    ...base.snapshot,
    description: "Permit for the caravan crossing at North Gate.",
    lines: [
      { ...base.snapshot.lines[0], label: "gp", amount: 6 },
      { ...base.snapshot.lines.at(-1), label: "Seals", amount: 2 },
    ],
    rewards: [{ ...base.snapshot.rewards.at(-1), label: "Receipt" }],
    title: "Caravan permit",
    series: null,
    category: { name: "Transport" },
  };

  quote.catalog = { ...quote.catalog, place: { name: "North Gate" }, inputs: {} };

  return { quote, invoiceId: base.id };
}

async function verifyBatch(panel, info) {
  await panel.getByLabel("Sort by").selectOption("real");
  await panel.getByLabel("Transaction type").selectOption("mass");
  await panel.getByLabel("Status").selectOption("partial");

  const card = panel.locator(".invoices-history-record-card");

  await expect(card).toHaveCount(1);
  await expect(card).toContainText("1 of 2 delivered");
  await expect(card.locator(".invoices-history-record-card__recipients")).toContainText(
    "Mira · Payer",
  );
  await capturePane(panel, 828, info, "gm-partial-mass-occurrence");
  await card.locator(".invoices-history-record-card__title").press("Enter");

  const detail = panel.locator(".invoices-history-record");

  await expect(
    detail
      .locator(".invoices-history-transaction-row")
      .filter({ hasText: "Bystander" })
      .getByText("Unsent"),
  ).toBeVisible();
  await expect(detail.getByText("Outstanding", { exact: true }).locator("+ dd")).toContainText(
    /2 gp.*1 Seals/s,
  );
  await capturePane(panel, 828, info, "gm-partial-roster-828");
  await detail.locator("[data-history-recipient]").press("Enter");
  await (await paneBack(panel)).press("Enter");
  await expect(detail.locator("[data-history-recipient]")).toBeFocused();
  await detail.getByRole("button", { name: /Weekly caravan permits/ }).press("Enter");
  await verifySchedule(panel.page(), info);
}

async function verifySchedule(page, info) {
  const schedule = page.locator('[data-manager-panel="series"]');

  await expect(schedule.getByRole("heading", { name: "Weekly caravan permits" })).toBeVisible();
  await expect(schedule).toContainText("11 Mar");

  const groups = schedule.locator("details[data-installment]");

  await expect(groups).toHaveCount(2);
  await expect(groups.first()).toHaveAttribute("open", "");
  await groups.last().locator("summary").press("Enter");

  const previous = groups.last().locator("[data-history-open]");

  await previous.click();
  await page.locator('[data-pane-controls][data-instance="history"] [data-pane-back]').click();
  await expect(previous).toBeFocused();
  await capturePane(schedule, 828, info, "schedule-issued-transactions");
  await schedule.getByRole("button", { name: "Edit schedule" }).click();
  await expect(schedule.locator("[data-schedule-mode] input:checked")).toHaveValue("now");
  await expect(schedule.locator("[data-schedule-mode] input:checked")).toBeDisabled();
}

async function verifyPersonal(panel, info) {
  await panel.getByLabel("Sort by").selectOption("real");
  await panel.getByLabel("Transaction type").selectOption("recurring");
  await panel.getByLabel("Status").selectOption("partial");
  await capturePane(panel, 828, info, "player-partial-recurring-wide");
  await capturePane(panel, 412, info, "player-partial-recurring");

  const title = panel.locator("[data-history-open]");

  await title.press("Enter");
  await expect(panel).not.toContainText("Bystander");
  await expect(panel.getByText("Mass · Recurring")).toHaveCount(0);
  await capturePane(panel, 412, info, "player-current-recipient-narrow");
  await capturePane(panel, 828, info, "player-current-recipient");
  await expect(panel.locator('[data-history-link^="series:"]')).toHaveCount(0);
  await expect(panel.getByRole("heading", { name: "Previous transactions" })).toHaveCount(0);
  await panel.locator("[data-card-collection]").press("Space");
  await expect(title).toBeFocused();
}

test("a shared Actor has a GM batch overview and private recurring recipient history", async ({
  world,
}, info) => {
  const { gm, open } = world;
  const payer = await open("Payer");
  const seed = await seedActor(gm, { shared: true });

  await seedIssuedDelivery(gm, seed);

  const source = await gm.evaluate(exampleQuote);
  const fixture = {
    ...source,
    ...(await gm.evaluate(saveExamples, { ...seed, quote: source.quote })),
  };

  for (const day of [11, 18])
    await gm.evaluate(saveOccurrence, {
      invoice: occurrence(fixture, day),
      invoiceId: day === 18 && fixture.invoiceId,
    });
  await verifyBatch(await history(gm), info);
  await verifyPersonal(await history(payer), info);
});

test("four recipients wrap into installment rows and an older issue restores focus", async ({
  world,
}, info) => {
  const gm = world.gm;

  await seedFourRecipients(gm);
  await checkGroupedRecipients(await history(gm), info);

  const manager = await openManager(gm);

  await manager.getByRole("button", { name: "Schedules", exact: true }).click();

  const panel = manager.locator('[data-manager-panel="series"]');

  await checkScheduleFilters(panel, info);
  await panel.locator("[data-schedule-roster]").click();
  await expect(panel.locator("[data-schedule-recipients]")).toBeFocused();

  const groups = panel.locator("[data-installment]");

  await expect(groups).toHaveCount(2);
  await capturePane(panel, 1628, info, "four-recipient-installments");

  const actions = panel.locator("[data-schedule-action]");

  expect(await actions.evaluateAll((nodes) => new Set(nodes.map((n) => n.offsetTop)).size)).toBe(1);

  const rows = groups.first().locator("[data-history-open]");

  expect(await rows.evaluateAll((nodes) => new Set(nodes.map((n) => n.offsetLeft)).size)).toBe(4);
  await groups.last().locator("summary").click();

  const previous = groups.last().locator("[data-history-open]").nth(2);

  await previous.click();
  await manager.locator('[data-pane-controls][data-instance="history"] [data-pane-back]').click();
  await expect(previous).toBeFocused();
});

async function seedFourRecipients(gm) {
  const seed = await seedActor(gm, { shared: true });

  await seedIssuedDelivery(gm, seed);

  const source = await gm.evaluate(exampleQuote);
  const fixture = {
    ...source,
    ...(await gm.evaluate(saveExamples, { ...seed, quote: source.quote, moreRecipients: true })),
  };

  for (const day of [11, 18]) {
    for (const pair of fixture.pairs) {
      const invoice = occurrence({ ...fixture, quote: { ...fixture.quote, ...pair } }, day);

      await gm.evaluate(saveOccurrence, { invoice });
    }
  }
}
