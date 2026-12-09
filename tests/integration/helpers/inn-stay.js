import { openComposePane } from "./compose-pane.js";
import { seedActor } from "./invoice.js";
import { catalogRecord } from "./service-list.js";
import { selectEntry } from "./catalog-choice.js";
export async function checkIn(gm, month = 4, year = 2027) {
  return gm.evaluate(
    async ({ monthNumber, yearNumber }) => {
      const cal = game.time.calendar;
      const estimate = cal.componentsToTime({
        year: yearNumber - (cal.years.yearZero ?? 0),
        day: monthNumber === 4 ? 90 : 31,
      });
      const monthStart = [0, 1, -1, 2, -2]
        .map((days) => estimate + days * 86400)
        .find((time) => {
          const date = cal.timeToComponents(time);
          return date.month === monthNumber - 1 && date.dayOfMonth === 0;
        });
      if (monthStart === undefined)
        throw Error("Could not locate the start of the requested month in the world calendar");
      const start = monthStart + 16 * 3600 + 20 * 60;
      await game.time.advance(start - game.time.worldTime);
      return start;
    },
    { monthNumber: month, yearNumber: year },
  );
}

export async function composeStay(gm, service) {
  await seedActor(gm);
  if (service) {
    const categoryId = await catalogRecord(gm, { kind: "category", name: "Lodging" });
    await catalogRecord(gm, {
      kind: "service",
      name: "Inn stay",
      categoryId,
      parameters: [],
      terms: {
        source: { type: "text", text: "Room and board" },
        price: [{ tender: '["actor","system.currency.gp",null,null]', amount: 2 }],
        rewards: [],
      },
    });
  }
  const app = await openComposePane(gm);
  if (service) {
    await app.getByRole("radio", { name: "Service quote" }).check();
    await selectEntry(app, "Service", /^Inn stay /);
  } else {
    await app.locator("[name=title]").fill("Inn stay");
    await app.locator("[data-catalog-prices] [data-currency-amount]").first().fill("2");
  }
  await app.locator("[data-recipient-pair]").first().check();
  await app.getByRole("radio", { name: "Recurring", exact: true }).check();
  return app;
}

export const advance = (gm, time) =>
  gm.evaluate((target) => game.time.advance(target - game.time.worldTime), time);
export const invoiceCount = (gm) =>
  gm.evaluate(async () => (await game.modules.get("adventurers-ledger").api.listInvoices()).length);
export const next = (gm) =>
  gm.evaluate(
    async () => (await game.modules.get("adventurers-ledger").api.listSeries())[0]?.timer.due,
  );
