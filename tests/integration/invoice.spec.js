import { captureUI } from "./helpers/evidence.js";
import { compose, history, incoming, issue, saved, seedActor } from "./helpers/invoice.js";
import { invoiceRecord } from "./helpers/payment.js";
import { expect, test } from "./helpers/world.js";

test("INV-W01 an online owner pays once and both users reopen the saved outcome", async ({
  world,
}, info) => {
  const { gm, open } = world;
  const payer = await open("Payer");
  const seed = await seedActor(gm);
  const description = "Dinner <strong>for two</strong>";
  const composer = await compose(gm, { ...seed, description, amount: 5 });
  await captureUI(gm, info, "invoice-composer");
  await composer.getByRole("button", { name: "Send", exact: true }).click();
  const popup = incoming(payer);
  await expect(popup.getByText(description, { exact: true })).toBeVisible();
  await captureUI(payer, info, "online-invoice");
  await popup.getByRole("button", { name: "Pay full balance" }).dblclick();
  const read = () => saved(gm, seed.actorId, description);
  await expect.poll(read).toMatchObject({ status: "paid", balance: 15 });
  await expect(gm.getByText("Transaction for Cora: Fulfilled.", { exact: true })).toBeVisible();
  await Promise.all([gm.reload(), payer.reload()]);
  for (const page of [gm, payer]) await expectPaidHistory(page, description);
  expect(await read()).toMatchObject({ status: "paid", balance: 15 });
  await info.attach("saved-invoice", {
    body: JSON.stringify(await read()),
    contentType: "application/json",
  });
  await captureUI(payer, info, "reopened-player-history");
  await captureUI(gm, info, "final-ui");
});

async function expectPaidHistory(page, description) {
  const reopened = await history(page);
  const record = reopened.locator("article").filter({ hasText: description });
  await expect(record.getByText("Charges: 5 gp")).toBeVisible();
  await expect(record.getByText("Cora · Payer · Fulfilled", { exact: true })).toBeVisible();
}

test("INV-W02 an offline owner can reopen a dismissed invoice and deny without payment", async ({
  world,
}, info) => {
  const { gm, open } = world;
  const seed = await seedActor(gm);
  await issue(gm, seed, "Lodging", 7);
  const payer = await open("Payer");
  const popup = incoming(payer);
  await expect(popup.getByText("Lodging")).toBeVisible();
  await popup.locator('button[data-action="close"]').click();
  await expect(popup).toBeHidden();
  await expect
    .poll(() => saved(gm, seed.actorId, "Lodging"))
    .toMatchObject({ status: "pending", balance: 20 });
  await (await history(payer)).getByRole("button", { name: "Review transaction" }).click();
  await expect(popup.getByText("Lodging")).toBeVisible();
  await payer.reload();
  await expect(popup.getByText("Lodging")).toBeVisible();
  await popup.getByRole("button", { name: "Decline" }).click();
  await expect
    .poll(() => saved(gm, seed.actorId, "Lodging"))
    .toMatchObject({ status: "denied", balance: 20 });
  await expect(gm.getByText("Transaction for Cora: Denied.", { exact: true })).toBeVisible();
  await captureUI(gm, info, "final-ui");
});

test("INV-W03 an offline recipient opens an invoice and queues payment before the GM reconnects", async ({
  world,
}, info) => {
  const { gm, open } = world;
  const enrolled = await open("Payer");
  const seed = await seedActor(gm);
  await gm.waitForFunction(
    (playerId) => game.users.get(playerId).getFlag("adventurers-ledger", "publicKeys"),
    seed.payerId,
  );
  const payerContext = enrolled.context();
  await enrolled.close();
  await issue(gm, seed, "Carriage", 4);
  const gameUrl = gm.url();
  const gmContext = gm.context();
  await gm.close();
  const payer = await payerContext.newPage();
  await payer.goto(gameUrl);
  await payer.waitForFunction(() => game.ready && !game.users.activeGM);
  await expect(incoming(payer)).toBeVisible();
  await incoming(payer).getByRole("button", { name: "Pay full balance" }).click();
  await expect(incoming(payer)).toBeHidden();
  const reconnected = await gmContext.newPage();
  await reconnected.goto(gameUrl);
  await reconnected.waitForFunction(() => game.ready && game.user.isGM);
  await expectQueuedResult(reconnected, seed.actorId);
  await captureUI(reconnected, info, "final-ui");
});

async function expectQueuedResult(gm, actorId) {
  await expect
    .poll(() => saved(gm, actorId, "Carriage"))
    .toMatchObject({ status: "paid", balance: 16 });
  const { history: ledger } = await invoiceRecord(gm, "Carriage");
  expect(ledger.events.map(({ type }) => type)).toEqual(["created", "viewed", "fulfilled"]);
}
