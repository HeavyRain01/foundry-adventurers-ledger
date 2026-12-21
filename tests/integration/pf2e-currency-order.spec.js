import { checkCurrencyOrder } from "./helpers/currency-order.js";
import { test } from "./helpers/world.js";

test("PF2e Compose orders Price and Rewards by descending value", async ({ world }, info) => {
  await checkCurrencyOrder(world.gm, info, ["Platinum", "Gold", "Silver", "Copper"]);
});
