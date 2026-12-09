import { expect, test } from "./helpers/world.js";
import { checkIn, composeStay, advance, invoiceCount, next } from "./helpers/inn-stay.js";
import { captureSchedule } from "./helpers/schedule.js";

async function checkDeliveries(gm, timestamps) {
  await expect.poll(() => invoiceCount(gm)).toBe(1);
  for (const [index, due] of timestamps.entries()) {
    await expect.poll(() => next(gm)).toBe(due);
    await advance(gm, due - 1);
    expect(await invoiceCount(gm)).toBe(index + 1);
    await advance(gm, due);
    await expect.poll(() => invoiceCount(gm)).toBe(index + 2);
  }
  await expect.poll(() => next(gm)).toBeNull();
  await advance(gm, timestamps[1] + 35 * 86400);
  expect(await invoiceCount(gm)).toBe(3);
}

async function enterMonthDay(app, day) {
  await app.getByRole("radio", { name: "Monthly", exact: true }).check();
  const input = app.getByLabel("Repeat on day");
  await expect(input).toHaveValue("1");
  await input.fill("0");
  await expect(app.locator("[data-schedule-summary]")).toContainText("whole day");
  await input.fill(String(day));
  await app.getByLabel("Repeat time").fill("08:00");
  await app.locator("[data-installments]").fill("3");
}

for (const short of [false, true]) {
  test(
    short
      ? "Monthly Service clamps February and restores March 31"
      : "Monthly Custom repeats on the 15th",
    async ({ world }, info) => {
      const gm = world.gm,
        start = await checkIn(gm, short ? 2 : 4, short ? 2026 : 2027);
      const app = await composeStay(gm, short);
      await enterMonthDay(app, short ? 31 : 15);
      const dates = short ? [27, 58] : [14, 44];
      const finalLabel = short ? "31 March 2026 · 08:00" : "15 May 2027 · 08:00";
      await expect(app.locator("[data-schedule-summary]")).toContainText(
        short ? "28 February 2026 · 08:00" : "15 April 2027 · 08:00",
      );
      await expect(app.locator("[data-final-invoice]")).toContainText(finalLabel);
      await captureSchedule(app, short ? 344 : 720, "monthly-repeat", info);
      await app.getByRole("button", { name: "Review transaction" }).click();
      const review = gm.getByRole("dialog", { name: "Review transaction" });
      await expect(review).toContainText(finalLabel);
      await review.getByRole("button", { name: "Schedule delivery" }).click();
      await checkDeliveries(
        gm,
        dates.map((days) => start - 8 * 3600 - 20 * 60 + days * 86400),
      );
    },
  );
}
