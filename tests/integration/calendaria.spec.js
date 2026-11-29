import { captureUI } from "./helpers/evidence.js";
import { seedActor } from "./helpers/invoice.js";
import { createSeries, openIssuance, readInvoices } from "./helpers/issuance.js";
import { invoicePopup } from "./helpers/payment.js";
import { expect, test } from "./helpers/world.js";

test.use({ withCalendaria: true });
test.skip(
  !process.env.E2E_FOUNDRY_CALENDARIA || !process.env.E2E_FOUNDRY_ATLAS,
  "Set the pinned Calendaria and 3DS:ATLAS fixture paths.",
);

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
  const reopened = await openIssuance(gm, "Recurring transactions");
  await reopened.getByRole("button", { name: "Set up Calendaria trigger" }).click();
  await expect(gm.getByText("Calendaria trigger is ready.", { exact: true })).toBeVisible();
  expect(await linkedNote(gm)).toEqual(note);
  await captureUI(gm, testInfo, "reused-calendaria-trigger");
}

async function disableCalendaria(gm) {
  await gm.evaluate(() =>
    game.settings.set("core", "moduleConfiguration", { "adventurers-ledger": true }),
  );
  await gm.reload();
  await gm.waitForFunction(() => game.ready && !game.modules.get("calendaria").active);
  const panel = await openIssuance(gm, "Recurring transactions");
  await expect(panel.getByText("Calendar guild dues", { exact: true })).toBeVisible();
  await expect(panel.getByRole("button", { name: "Set up Calendaria trigger" })).toHaveCount(0);
  expect(
    await gm.evaluate(async () => {
      const api = game.modules.get("adventurers-ledger").api;
      const [series] = await api.listSeries();
      return api.issueOccurrence(series.id, "test:manual");
    }),
  ).toMatchObject({ created: true });
}

test("INV-R02 Calendaria fires and reuses one recurring note across multiple occurrences", async ({
  world,
}, testInfo) => {
  const { gm, open } = world;
  await gm.waitForFunction(() => globalThis.CALENDARIA?.api.getActiveCalendar());
  const payer = await open("Payer");
  const { actorId } = await seedActor(gm);
  const { panel } = await createSeries(gm, actorId, "Calendar dues", "Calendar guild dues");
  const link = panel.getByRole("button", { name: "Set up Calendaria trigger" });
  await link.click();
  await expect(panel.getByText("Calendaria linked", { exact: true })).toBeVisible();
  const first = await linkedNote(gm);
  expect(first.count).toBe(1);
  await advanceTo(gm, first.due);
  const popup = invoicePopup(payer, "Calendar dues");
  await expect(popup).toBeVisible();
  await expect.poll(() => readInvoices(gm)).toMatchObject([{ status: "pending" }]);
  await expect.poll(async () => (await linkedNote(gm)).due).toBeGreaterThan(first.due);
  const second = await linkedNote(gm);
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
