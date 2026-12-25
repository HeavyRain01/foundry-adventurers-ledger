import { test, expect } from "./helpers/world.js";
import { seedActor } from "./helpers/invoice.js";
import { chooseRecipient } from "./helpers/recipients.js";
import { guidedPane, capture } from "./helpers/guided.js";
import { catalogRecord } from "./helpers/service-list.js";
import { selectEntry } from "./helpers/catalog-choice.js";
import { ledger } from "./helpers/shared-flow.js";

async function start(gm, priceInput = "parcels") {
  const actors = [await seedActor(gm), await seedActor(gm)];
  await catalogRecord(gm, {
    kind: "service",
    name: "Guild courier",
    image: "icons/environment/settlement/tavern.webp",
    parameters: [
      { name: "parcels", type: "number" },
      { name: "bonus", type: "inlineRoll", formula: "2d6" },
    ],
    terms: {
      source: { type: "text", text: "Party roll {{bonus}} for {{parcels}} parcels." },
      price: [{ tender: '["actor","system.currency.gp",null,null]', parameter: priceInput }],
      rewards: [
        {
          tenderId: '["actor","system.currency.sp",null,null]',
          expression: "(@parcels + @bonus) / 2",
        },
      ],
    },
  });
  return openCourier(gm, actors);
}

async function openCourier(gm, actors) {
  const host = await guidedPane(gm, 740);
  await host.getByRole("radio", { name: "Service quote" }).check();
  await selectEntry(host, "Service", "Guild courier");
  await next(host, "recipients");
  for (const { actorId, payerId } of actors) await chooseRecipient(host, actorId, payerId);
  await host.locator("[data-delivery=shared]").click();
  await next(host, "inputs");
  await host.getByLabel("parcels", { exact: true }).fill("5");
  return host;
}

async function next(host, step) {
  await host.locator("[data-guide-next]").click();
  await expect(host).toHaveAttribute("data-guided-step", step);
  const note = host.locator("[data-compose-prompt] [data-estimate-note]");
  if (step === "inputs") await expect(note).toBeVisible();
  else await expect(note).toBeHidden();
}

async function checkRehearsal(host) {
  const review = host.locator(".invoices-review-page");
  await expect(review.locator("[data-estimate-note]")).toContainText("once for the party");
  await expect(review.locator(".invoices-party-totals")).toContainText("≈6");
  await expect(review.locator(".invoices-rich-description")).toContainText("Party roll ≈7");
  const rehearsal = review.getByRole("navigation", { name: "Player preview" });
  await expect(rehearsal.locator("button")).toHaveCount(3);
  await expect(rehearsal.locator("button:not([data-incomplete]) b:visible")).toHaveCount(0);
  await previewImage(host, review);
  await expect(review.locator("[data-player-alert]")).toHaveCount(0);
  return review;
}

async function previewImage(host, review) {
  const gm = host.page();
  const artwork = review.locator("[data-invoice-artwork] button");
  await expect(artwork).toHaveCSS("width", "68px");
  await artwork.press("Space");
  await gm.locator(".image-popout").getByRole("button", { name: "Close Window" }).press("Enter");
  await expect(artwork).toBeFocused();
  await capture(host, "shared-estimate");
}

test("Shared uses the same delivery roll in the reward and the party description", async ({
  world: { gm, open },
}) => {
  const payer = await open("Payer");
  const host = await start(gm);
  for (const step of ["price", "rewards", "presentation", "delivery"]) await next(host, step);
  await host.locator("[data-player-alert] input[value=open]").check();
  await host.locator("[data-guide-next]").click();
  const review = await checkRehearsal(host);
  await review.locator("[data-action=issue]").click();
  await expect(review).toBeHidden();
  const party = payer.locator("[data-shared-root]:visible");
  await expect(party).toBeVisible();
  await expect(party.locator(".invoices-invoice-steps__title")).toHaveCount(0);
  await expect(party.locator("nav button b")).toHaveCount(3);
  await expect(party.locator("[data-invoice-artwork] button")).toHaveCSS("height", "68px");
  await expect(party).not.toContainText("≈");
  const message = await party.locator(".invoices-rich-description").innerText();
  const total = Number(message.match(/Party roll (\d+)/)?.[1]);
  expect(total).toBeGreaterThanOrEqual(2);
  expect(total).toBeLessThanOrEqual(12);
  await expect(party.locator(".invoices-party-totals")).toContainText(
    Math.round((5 + total) / 2) + " sp",
  );
  await expect.poll(async () => (await ledger(gm)).length).toBe(1);
  await capture(party, "delivered");
});

test("Scheduled Shared rolls once when due and reuses the result on both sides", async ({
  world: { gm, open },
}) => {
  const payer = await open("Payer");
  const host = await start(gm, "bonus");
  for (const step of ["price", "rewards", "presentation", "delivery"]) await next(host, step);
  await host.locator("[data-schedule-mode] [value=once]").check();
  await host.locator("[data-clock]").fill("12:15");
  await host.locator("[data-player-alert] input[value=open]").check();
  await host.locator("[data-guide-next]").click();
  const review = host.locator(".invoices-review-page");
  await expect(review.locator(".invoices-party-totals")).toContainText("≈7");
  await expect(review.locator("[data-player-alert]")).toHaveCount(0);
  await review.locator("[data-action=issue]").click();
  await expect(review).toBeHidden();
  expect(await ledger(payer)).toHaveLength(0);
  await gm.evaluate(() => game.time.advance(172800));
  const party = payer.locator("[data-shared-root]:visible");
  await expect(party).toBeVisible();
  const message = await party.locator(".invoices-rich-description").innerText();
  const roll = Number(message.match(/Party roll (\d+)/)?.[1]);
  const totals = party.locator(".invoices-party-totals");
  await expect(totals).toContainText(roll + " gp");
  await expect(totals).toContainText(Math.round((5 + roll) / 2) + " sp");
  await expect(party).not.toContainText("≈");
  await gm.evaluate(() => game.time.advance(172800));
  await expect(party.locator(".invoices-rich-description")).toHaveText(message);
  expect(await ledger(payer)).toHaveLength(1);
  await capture(party, "scheduled-party");
});
