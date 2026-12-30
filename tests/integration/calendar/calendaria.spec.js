import { captureUI } from "../helpers/evidence.js";
import { history, seedActor } from "../helpers/invoice.js";
import { createSeries, readInvoices } from "../helpers/issuance.js";
import { invoicePopup } from "../helpers/payment.js";
import { expect, test } from "../helpers/world.js";

test.use({ withCalendaria: true });
test.skip(
  !process.env.E2E_FOUNDRY_CALENDARIA || !process.env.E2E_FOUNDRY_ATLAS,
  "Set the pinned Calendaria and 3DS:ATLAS fixture paths.",
);

async function checkScheduled(gm) {
  const card = (await history(gm)).locator(".invoices-history-record-card");
  await expect(card).toHaveCount(0);
  return card;
}

function linkedNote(gm) {
  return gm.evaluate(async () => {
    const [series] = await game.modules.get("adventurers-ledger").api.listSeries();
    const { api } = globalThis.CALENDARIA;
    const note = api.getNote(series.trigger.noteId);
    return {
      id: note.id,
      due: api.dateToTimestamp(note.flagData.startDate),
      count: api
        .getAllNotes()
        .filter((entry) => entry.flagData.subjects?.includes(`JournalEntry.${series.id}`)).length,
    };
  });
}

function advanceTo(gm, due) {
  return gm.evaluate(
    (target) => globalThis.CALENDARIA.api.advanceTime(target - game.time.worldTime + 1),
    due,
  );
}

async function relink(gm, note, testInfo) {
  await gm.reload();
  await gm.waitForFunction(() => game.ready && globalThis.CALENDARIA?.api.getActiveCalendar());
  expect(await linkedNote(gm)).toEqual(note);
  await captureUI(gm, testInfo, "reused-calendaria-trigger");
}

async function firstDelivery(gm, first) {
  const scheduled = await checkScheduled(gm);
  await advanceTo(gm, first.due);
  await expect(scheduled).toContainText("Recurring");
}

async function disableCalendaria(gm) {
  await gm.evaluate(() =>
    game.settings.set("core", "moduleConfiguration", { "adventurers-ledger": true }),
  );
  await gm.reload();
  await gm.waitForFunction(() => game.ready && !game.modules.get("calendaria").active);
  const [series] = await gm.evaluate(() => game.modules.get("adventurers-ledger").api.listSeries());
  expect(series.name).toBe("Calendar guild dues");
}

async function scheduleDues(gm) {
  const { actorId } = await seedActor(gm);
  await createSeries(gm, actorId, "Calendar dues", "Calendar guild dues");
  await expect
    .poll(() =>
      gm.evaluate(
        async () =>
          (await game.modules.get("adventurers-ledger").api.listSeries())[0]?.trigger?.noteId,
      ),
    )
    .toBeTruthy();
  return linkedNote(gm);
}

test("INV-R02 Calendaria fires and reuses one recurring note across multiple occurrences", async ({
  world,
}, testInfo) => {
  const { gm, open } = world;
  await gm.evaluate(() => globalThis.CALENDARIA.api.setActiveCalendar("gregorian"));
  const payer = await open("Payer");
  const first = await scheduleDues(gm);
  expect(first.count).toBe(1);
  await firstDelivery(gm, first);
  const popup = invoicePopup(payer, "Calendar dues");
  await expect(popup.getByText("Planned when issued", { exact: true })).toBeVisible();
  await expect.poll(() => readInvoices(gm)).toMatchObject([{ status: "pending" }]);
  await expect.poll(async () => (await linkedNote(gm)).due).toBeGreaterThan(first.due);
  const second = await linkedNote(gm);
  await popup.getByLabel("Comment (optional unless declining)").fill("Returning tomorrow.");
  await popup.getByRole("button", { name: "Decline" }).click();
  await expect.poll(() => readInvoices(gm)).toMatchObject([{ status: "denied" }]);
  await relink(gm, second, testInfo);
  await advanceTo(gm, second.due);
  await expect(popup).toBeVisible();
  await expect
    .poll(async () => (await readInvoices(gm)).map(({ status }) => status).sort())
    .toEqual(["denied", "pending"]);
  await disableCalendaria(gm);
});
