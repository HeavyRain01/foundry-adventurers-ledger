import { captureUI } from "./helpers/evidence.js";
import { history } from "./helpers/invoice.js";
import { invoicePopup, invoiceRecord, mixedQuote, sendQuote } from "./helpers/payment.js";
import { expect, test } from "./helpers/world.js";

function seedPf2eClock(gm) {
  return gm.evaluate(async () => {
    const payer = game.users.find((user) => user.name === "Payer");
    const actor = await foundry.documents.Actor.create({
      name: "Jessa",
      type: "character",
      ownership: { [payer.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER },
    });
    await actor.inventory.addCoins({ gp: 5 });
    await game.settings.set("pf2e", "worldClock", {
      ...game.settings.get("pf2e", "worldClock"),
      worldCreatedOn: "2020-06-02T03:04:05Z",
      showClockButton: false,
      dateTheme: "AR",
      timeConvention: 24,
    });
    return { actorId: actor.id, payerId: payer.id };
  });
}

async function savedClock(gm, description, index) {
  return (await invoiceRecord(gm, description))?.history.events.at(index)?.gameTime;
}

async function advanceClock(gm) {
  await gm.evaluate(() => game.pf2e.worldClock.render({ force: true }));
  const clock = gm.locator("#world-clock");
  await expect(clock.locator(".window-content header")).toHaveText(/03:04:05/);
  await clock.locator('[data-advance-time="3600"]').click();
  await expect(clock.locator(".window-content header")).toHaveText(/04:04:05/);
  await clock.getByRole("button", { name: "Close Window" }).click();
}

async function verifySavedClock(gm, description, first, info) {
  await gm.reload();
  await gm.waitForFunction(() => game.ready && canvas.ready);
  expect(await savedClock(gm, description, 0)).toEqual(first);
  const row = (await history(gm)).locator("article").filter({ hasText: description });
  await row.getByText("Status history", { exact: true }).click();
  const issued = row.getByRole("listitem").filter({ hasText: "Issued" });
  await expect(issued.getByText(first.display, { exact: false })).toBeVisible();
  await captureUI(gm, info, "pf2e-world-clock-history");
}

test("TX-T04 uses the PF2e world clock epoch and theme when its toolbar button is hidden", async ({
  world,
}, info) => {
  const { gm, open } = world;
  const payer = await open("Payer");
  const seed = await seedPf2eClock(gm);
  const description = "Pathfinder charter";
  await sendQuote(await mixedQuote(gm, seed, description, [["Gold", 2]]));
  const first = await savedClock(gm, description, 0);
  expect(first).toMatchObject({
    providerId: "adventurers-ledger:pf2e",
    calendarId: "AR",
    worldSeconds: 0,
    display: expect.stringMatching(/4720.*03:04:05$/),
  });
  await advanceClock(gm);
  await invoicePopup(payer, description).getByRole("button", { name: "Pay full balance" }).click();
  await expect.poll(() => invoiceRecord(gm, description)).toMatchObject({ status: "paid" });
  expect(await savedClock(gm, description, -1)).toMatchObject({
    worldSeconds: 3600,
    display: expect.stringMatching(/4720.*04:04:05$/),
  });
  await verifySavedClock(gm, description, first, info);
});
