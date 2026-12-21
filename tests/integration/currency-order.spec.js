import { checkCurrencyOrder } from "./helpers/currency-order.js";
import { test } from "./helpers/world.js";

test("D&D 5e Compose orders Price and Rewards by descending value", async ({ world }, info) => {
  await checkCurrencyOrder(world.gm, info, ["pp", "gp", "ep", "sp", "cp"]);
});
