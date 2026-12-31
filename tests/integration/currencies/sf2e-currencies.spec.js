import { verifyCurrencyIcon } from "../helpers/currency-icons.js";
import { test } from "../helpers/world.js";

test.skip(!process.env.E2E_FOUNDRY_SF2E, "Set the SF2e system fixture path.");

test("SF2e Credits stay whole and retain their storage when the icon changes", async ({
  world,
}, info) => {
  await verifyCurrencyIcon(
    world.gm,
    info,
    "credits",
    "icons/sundries/gaming/playing-cards-grey.webp",
  );
});
