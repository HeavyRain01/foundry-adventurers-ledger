import { verifyCurrencyIcon } from "../helpers/currency-icons.js";
import { test } from "../helpers/world.js";

test("INV-P09 PF2e currency icon can be changed, reloaded, and reset", async ({ world }, info) => {
  await verifyCurrencyIcon(
    world.gm,
    info,
    "gp",
    "systems/pf2e/icons/equipment/treasure/currency/gold-pieces.webp",
  );
});
