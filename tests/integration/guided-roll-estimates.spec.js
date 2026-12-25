import { test, expect } from "./helpers/world.js";
import { seedActor } from "./helpers/invoice.js";
import { chooseRecipient } from "./helpers/recipients.js";
import { guidedPane, capture } from "./helpers/guided.js";
import { catalogRecord } from "./helpers/service-list.js";
import { selectEntry } from "./helpers/catalog-choice.js";
import { sizeComposePane } from "./helpers/compose-pane.js";

async function openCourier(gm) {
  const { actorId, payerId } = await seedActor(gm);
  await catalogRecord(gm, {
    kind: "service",
    name: "Guild courier",
    parameters: [
      { name: "parcels", type: "number" },
      { name: "bonus", type: "inlineRoll", formula: "2d6" },
      { name: "sealed", type: "inlineRoll", formula: "1d20" },
    ],
    terms: {
      source: { type: "text", text: "Deliver {{parcels}} parcels." },
      price: [{ tender: '["actor","system.currency.gp",null,null]', parameter: "parcels" }],
      rewards: [
        {
          tenderId: '["actor","system.currency.sp",null,null]',
          expression: "(@parcels + @bonus) / 2",
        },
        { tenderId: '["actor","system.currency.cp",null,null]', parameter: "sealed", secret: true },
      ],
    },
  });
  const host = await guidedPane(gm, 2128);
  await host.getByRole("radio", { name: "Service quote" }).check();
  await selectEntry(host, "Service", "Guild courier");
  await host.locator("[data-guide-next]").click();
  await chooseRecipient(host, actorId, payerId);
  await host.locator("[data-guide-next]").click();
  return host;
}

async function changeParcels(host) {
  const count = host.getByLabel("parcels", { exact: true });
  const disclosure = host.locator("[data-formula-preview] summary");
  const calculation = host.locator("[data-formula-side=rewards]").filter({ hasText: "@bonus" });
  await count.fill("2");
  await disclosure.press("Enter");
  await expect(calculation).toContainText("≈5");
  await count.fill("4");
  await expect(calculation).toBeVisible();
  await expect(calculation).toContainText("(4 + 7) / 2");
  await expect(calculation).toContainText("≈6");
  await capture(host, "expanded");
  await disclosure.press("Space");
  await expect(disclosure).toBeFocused();
  await expect(calculation).toBeHidden();
  await expect(host.locator("[data-adjustment-summary]")).toContainText("≈6");
  await capture(host, "collapsed");
}

test("A mixed quote shows the average through Review without revealing sealed dice", async ({
  world: { gm },
}) => {
  const host = await openCourier(gm);
  await changeParcels(host);
  const hint = host.locator("[data-compose-prompt] [data-estimate-note]");
  await expect(hint).toBeVisible();
  const footer = host.locator("[data-draft-summary]");
  for (const step of ["price", "rewards", "presentation", "delivery"]) {
    if (step === "presentation") await sizeComposePane(host, 740);
    await host.locator("[data-guide-next]").click();
    await expect(host).toHaveAttribute("data-guided-step", step);
    await expect(hint).toBeHidden();
    await expect(footer.locator("[data-side=price]")).toHaveCount(step === "price" ? 0 : 1);
    await expect(footer.locator("[data-side=rewards]")).toHaveCount(step === "rewards" ? 0 : 1);
    const panel = host.locator("[data-adjustment=rewards] [data-guided-comparison]");
    await expect(step === "rewards" ? panel : footer).toContainText("≈6 Silver");
    await capture(host, "mixed-" + step);
  }
  await host.locator("[data-guide-next]").click();
  const review = host.locator(".invoices-review-page");
  await expect(review.locator("[data-roll-estimate]")).toHaveText("≈6");
  await expect(review).toContainText("Average 7");
  await expect(review).not.toContainText("1d20");
  await expect(review).not.toContainText("10.5");
  await capture(host, "mixed-review");
});
