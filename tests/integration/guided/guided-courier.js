import { expect } from "../helpers/world.js";
import { seedActor } from "../helpers/invoice.js";
import { chooseRecipient } from "../helpers/recipients.js";
import { guidedPane } from "./guided.js";
import { catalogRecord } from "../helpers/service-list.js";
import { selectEntry } from "../helpers/catalog-choice.js";

function courierInputs(tableId) {
  const parameters = [
    { name: "parcels", type: "number" },
    { name: "contact", type: "text" },
    { name: "window", type: "choice", options: ["Morning", "Evening"] },
  ];
  if (tableId)
    parameters.push(
      { name: "receipt", type: "item" },
      { name: "route", type: "rollTable", tableId },
      { name: "bonus", type: "inlineRoll", formula: "1d4" },
    );
  return parameters;
}

async function seedCourier(gm, tableId) {
  const delivery = "Deliver {{parcels}} parcels to {{contact}}. {{window}}.";
  await catalogRecord(gm, {
    kind: "service",
    name: "Guild courier",
    parameters: courierInputs(tableId),
    terms: {
      source: { type: "text", text: tableId ? delivery + " {{receipt}}. {{route}}." : delivery },
      price: [
        {
          tender: '["actor","system.currency.gp",null,null]',
          ...(tableId ? { expression: "@parcels + @bonus" } : { amount: 4 }),
        },
      ],
      rewards: [
        { tenderId: '["actor","system.currency.sp",null,null]', parameter: "parcels" },
        ...(tableId ? [{ itemInput: "receipt", amount: 1 }] : []),
      ],
    },
  });
}

export async function openInputs(gm, tableId) {
  const { actorId, payerId } = await seedActor(gm);
  await seedCourier(gm, tableId);
  const host = await guidedPane(gm, 2128);
  await host.getByRole("radio", { name: "Service quote" }).check();
  await selectEntry(host, "Service", "Guild courier");
  await host.locator("[data-guide-next]").click();
  await chooseRecipient(host, actorId, payerId);
  await host.locator("[data-guide-next]").click();
  await expect(host).toHaveAttribute("data-guided-step", "inputs");
  return host;
}
