import { expect, test } from "./helpers/world.js";
import { checkIn, composeStay, advance, invoiceCount, next } from "./helpers/inn-stay.js";
import { captureSchedule } from "./helpers/schedule.js";

async function configure(app, count) {
  await expect(app.locator("[data-date=first] input")).toHaveValue("");
  await expect(app.locator("[data-date=first] input")).toHaveAttribute("placeholder", "Now");
  await expect(app.getByLabel("First invoice time")).toHaveValue("16:20");
  await expect(app.getByLabel("Repeat time")).toHaveValue("16:20");
  await expect(app.locator("[data-final-invoice]")).toBeHidden();
  await app.getByLabel("Repeat time").fill("08:00");
  await app.locator("[data-installments]").fill("0");
  await expect(app.locator("[data-schedule-summary]")).toContainText("positive whole");
  await app.locator("[data-installments]").fill(String(count));
  await expect(app.locator("[data-final-invoice]")).toContainText(count + " April 2027 · 08:00");
  await expect(app.locator("[data-schedule-summary]")).toContainText("2 April 2027 · 08:00");
}

async function confirm(gm, app, start, count) {
  await app.getByRole("button", { name: "Review transaction" }).click();
  const review = gm.getByRole("dialog", { name: "Review transaction" });
  await expect(review).toContainText("Final invoice");
  await expect(review).toContainText(count + " April 2027 · 08:00");
  await advance(gm, start + 90);
  await review.getByRole("button", { name: "Schedule delivery" }).click();
  await expect.poll(() => invoiceCount(gm)).toBe(1);
  const morning = start - 8 * 3600 - 20 * 60 + 86400;
  await expect.poll(() => next(gm)).toBe(morning);
  return morning;
}

for (const service of [false, true]) {
  test(
    (service ? "Service" : "Custom") +
      " inn stay bills at check-in, then at 08:00 through the final installment",
    async ({ world }, info) => {
      test.setTimeout(120000);
      const gm = world.gm,
        start = await checkIn(gm);
      const app = await composeStay(gm, service),
        count = service ? 3 : 30;
      await configure(app, count);
      await captureSchedule(app, service ? 322 : 720, "inn-stay", info);
      let morning = await confirm(gm, app, start, count);
      for (let invoice = 2; invoice <= count; invoice++) {
        await advance(gm, morning - 1);
        expect(await invoiceCount(gm)).toBe(invoice - 1);
        await advance(gm, morning);
        morning += 86400;
        await expect.poll(() => next(gm)).toBe(invoice === count ? null : morning);
        expect(await invoiceCount(gm)).toBe(invoice);
      }
      await advance(gm, morning + 86400);
      expect(await invoiceCount(gm)).toBe(count);
    },
  );
}

async function selectWeekdays(app, together) {
  const weekdays = app.getByRole("radio", { name: "Weekdays", exact: true });
  await weekdays.check();
  const picker = app.getByRole("group", { name: "Repeat on" });
  await expect(picker.locator("input:checked")).toHaveCount(5);
  for (const input of await picker.getByRole("checkbox").all()) await input.uncheck();
  await expect(app.locator("[data-schedule-summary]")).toHaveText("Choose a repeat day.");
  const wednesday = picker.getByRole("checkbox", { name: "Wednesday" });
  await wednesday.focus();
  await wednesday.press("Space");
  if (together) await picker.getByRole("checkbox", { name: "Thursday" }).check();
  await app.getByRole("radio", { name: "Daily", exact: true }).check();
  await weekdays.check();
  await expect(wednesday).toBeChecked();
  await app.getByLabel("Repeat time").fill("08:00");
  await app.locator("[data-installments]").fill("3");
}

async function checkSelectedDeliveries(gm, start, dates) {
  const morning = start - (8 * 3600 + 20 * 60);
  for (const [index, day] of dates.entries()) {
    const due = morning + (day - 1) * 86400;
    await expect.poll(() => next(gm)).toBe(due);
    await advance(gm, due - 1);
    expect(await invoiceCount(gm)).toBe(index + 1);
    await advance(gm, due);
    await expect.poll(() => invoiceCount(gm)).toBe(index + 2);
  }
  await expect.poll(() => next(gm)).toBeNull();
  await advance(gm, morning + 20 * 86400);
  expect(await invoiceCount(gm)).toBe(3);
}

for (const together of [false, true]) {
  test(
    together ? "Service bills Wednesday and Thursday" : "Custom bills Wednesday only",
    async ({ world }, info) => {
      const gm = world.gm,
        start = await checkIn(gm);
      const app = await composeStay(gm, together);
      await selectWeekdays(app, together);
      // April 1 is Saturday in this D&D world.
      const dates = [5, together ? 6 : 12];
      const final = (together ? "Thursday, 6" : "Wednesday, 12") + " April 2027 · 08:00";
      await expect(app.locator("[data-schedule-summary]")).toContainText(
        "Wednesday, 5 April 2027 · 08:00",
      );
      await expect(app.locator("[data-final-invoice]")).toContainText(final);
      await captureSchedule(app, together ? 344 : 720, "weekday-selection", info);
      await app.getByRole("button", { name: "Review transaction" }).click();
      const review = gm.getByRole("dialog", { name: "Review transaction" });
      await expect(review).toContainText("Final invoice · " + final);
      await review.getByRole("button", { name: "Schedule delivery" }).click();
      await expect.poll(() => invoiceCount(gm)).toBe(1);
      await checkSelectedDeliveries(gm, start, dates);
    },
  );
}
