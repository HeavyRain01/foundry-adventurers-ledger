import { captureUI } from "./helpers/evidence.js";
import { expect, test } from "./helpers/world.js";

test("INV-I01 starts with a fresh world and browser, then dirties both", async ({
  world,
}, info) => {
  const { gm } = world;
  expect(
    await gm.evaluate(() => ({ actors: game.actors.size, dirty: localStorage.getItem("dirty") })),
  ).toEqual({ actors: 0, dirty: null });
  await gm.evaluate(async () => {
    localStorage.setItem("dirty", "yes");
    await foundry.documents.Actor.create({ name: "Isolation Actor", type: "character" });
  });
  expect(await gm.evaluate(() => game.actors.size)).toBe(1);
  await captureUI(gm, info, "final-ui");
  if (process.env.E2E_VERIFY_FAILURE === "1") {
    expect(await gm.evaluate(() => game.actors.size), "Intentional trace retention probe").toBe(0);
  }
});

test("INV-I02 a second world and browser contain no previous state", async ({ world }, info) => {
  const { gm } = world;
  expect(
    await gm.evaluate(() => ({
      actors: game.actors.size,
      journals: game.journal.size,
      scene: game.scenes.active?.name,
      dirty: localStorage.getItem("dirty"),
    })),
  ).toEqual({ actors: 0, journals: 0, scene: "Invoice Test Scene", dirty: null });
  await captureUI(gm, info, "final-ui");
});
