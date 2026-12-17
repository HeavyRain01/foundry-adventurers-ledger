import { expect, test } from "./world.js";
import { catalogRecord } from "./service-list.js";
import { openManager } from "./manager.js";

import { seedActor } from "./invoice.js";

export async function setup(gm, parameters = []) {
  await seedActor(gm);
  const serviceId = await catalogRecord(gm, {
    kind: "service",
    name: "Courier",
    parameters,
    terms: { price: [{ tender: '["actor","system.currency.gp",null,null]', amount: 8 }] },
  });
  const placeId = await catalogRecord(gm, {
    version: 4,
    kind: "place",
    name: "Guild Hall",
    links: [
      {
        attachment: { id: "guildCourierLink", serviceId, name: "Courier", terms: {} },
        overrides: [],
      },
    ],
  });
  const ledger = await openManager(gm);
  return { ledger, serviceId, placeId, dialog: ledger.locator(".invoices-draft-dialog") };
}
export async function reviewScheduleExit(panel) {
  await panel.locator("[data-schedule-discard]").click();
  const dialog = panel.page().locator(".invoices-draft-dialog");
  await dialog.screenshot({ path: test.info().outputPath("schedule.png") });
  await dialog.getByText("Keep editing").click();
  await panel.locator("[data-schedule-discard]").click();
  await dialog.getByText("Save and notify").click();
  await panel
    .page()
    .getByRole("dialog", { name: "Review transaction" })
    .getByRole("button", { name: "Save and notify" })
    .click();
}
export function seedJournal(gm) {
  return gm.evaluate(
    async () =>
      (
        await foundry.documents.JournalEntry.create({
          name: "Private inn notes",
          ownership: { default: 0 },
        })
      ).id,
  );
}

export async function expectPrivateJournal(gm, journalId, payerId) {
  expect(
    await gm.evaluate(
      ({ journalId, payerId }) =>
        game.journal.get(journalId).testUserPermission(game.users.get(payerId), "LIMITED"),
      { journalId, payerId },
    ),
  ).toBe(false);
}
