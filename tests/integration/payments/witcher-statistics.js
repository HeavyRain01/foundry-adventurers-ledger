import { chooseDisplay, viewStatistics } from "../helpers/conversion.js";
import { openStatisticsPlayer, seedStatistics, captureStatistics } from "../helpers/statistics.js";
import { expect } from "../helpers/world.js";
import { openCurrencies } from "../helpers/manager.js";

async function actorsAndRates() {
  const player = game.users.find((user) => user.name === "Payer");
  const actors = await foundry.documents.Actor.createDocuments(
    ["Mira", "Jules"].map((name) => ({ name, type: "character", ownership: { [player.id]: 3 } })),
  );
  const definitions = ["crown", "floren"].map((unit) => ({
    kind: "actor",
    path: "system.currency." + unit,
    label: unit === "crown" ? "Crowns" : "Florens",
  }));
  await game.settings.set("adventurers-ledger", "paymentCurrencies", { definitions });
  return { payer: player.id, actors: actors.map((actor) => actor.id), definitions };
}

const groups = [
  ["Lodging", "#eab86f"],
  ["Guild", "#ab9ae8"],
  ["Travel", "#6ac7c0"],
  ["", ""],
];
// Day, Actor, category, Crowns and Florens from the paired Penpot boards.
const grants = [
  [0, 0, 0, 4, 3],
  [0, 0, 0, 0, 1],
  [1, 0, 0, 8, 8],
  [3, 0, 0, 8, 8],
  [3, 0, 1, 4, 4],
  [4, 0, 1, 6, 6],
  [5, 0, 1, 2, 2],
  [5, 1, 1, 2, 2],
  [6, 1, 2, 10, 10],
  [6, 1, 3, 4, 4],
];
function witcherRecords(seed) {
  return grants.map(([day, actor, category, crowns, florens], index) => {
    const [name, color] = groups[category];
    const timestamp = new Date();
    timestamp.setDate(timestamp.getDate() - 6 + day);
    const rewards = seed.definitions
      .map((definition, i) => ({ ...definition, amount: [crowns, florens][i] }))
      .filter((line) => line.amount);
    if (index === 0)
      rewards.push({
        kind: "item",
        sourceId: "Item.GuildCourierSeals",
        label: "Courier Seals",
        amount: 6,
      });
    return {
      snapshot: {
        version: 7,
        actorId: seed.actors[actor],
        actorName: actor === 0 ? "Mira" : "Jules",
        recipientId: seed.payer,
        recipientName: "Payer",
        category: name ? { id: name, name, color } : null,
        lines: [],
        rewards,
      },
      payments: [{ day, timestamp: timestamp.getTime(), amounts: [] }],
    };
  });
}

async function checkRateBoard(gm, info) {
  const pane = await openCurrencies(gm);
  await pane.getByRole("button", { name: "Conversions", exact: true }).click();
  const editor = pane.locator(".invoices-reporting-currency-settings");
  await gm
    .locator("#notifications .notification")
    .evaluateAll((notes) => notes.forEach((note) => note.click()));
  await expect(gm.locator("#notifications .notification")).toHaveCount(0);
  await editor.evaluate((el) => {
    el.style.width = "484px";
    el.style.maxWidth = "none";
  });
  const rate = editor.getByRole("textbox", { name: /Florens/ });
  await expect(rate).toHaveValue("3");
  await captureStatistics(editor, info.outputPath("witcher-draft-484.png"));
  await rate.fill("0");
  await expect(editor.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
  await captureStatistics(editor, info.outputPath("witcher-invalid-484.png"));
  await rate.fill("1/3");
  await editor.getByRole("button", { name: "Save", exact: true }).click();
  await expect(pane.getByRole("button", { name: "Conversions", exact: true })).toBeFocused();
}

async function separateRewards(view, info) {
  await view.getByLabel("Rewards", { exact: true }).check();
  await view.getByLabel("Group by", { exact: true }).selectOption("actor");
  await view.getByLabel("Interval").selectOption("day");
  await chooseDisplay(view, "Separate currencies");
  await view.locator("[data-tender-toggle]").click();
  await view.getByRole("button", { name: "Florens", exact: true }).click();
  const totals = view.locator(".invoices-tender-totals");
  await expect(totals).toContainText("48 Florens");
  await expect(totals).toContainText("48 Crowns");
  await expect(totals).toContainText("6 Courier Seals");
  await captureStatistics(view, info.outputPath("witcher-separate-412.png"));
}

async function checkConvertedShare(view) {
  const pie = view.getByLabel("Group by (pie chart)");
  await pie.selectOption("actor");
  await expect(view.locator(".invoices-statistics-share li strong")).toHaveText([
    "128 Crowns · 66.67%",
    "64 Crowns · 33.33%",
  ]);
  await pie.selectOption("category");
}

export async function witcherStatistics({ gm, open }, info) {
  const payer = await openStatisticsPlayer(gm, open);
  const seed = await gm.evaluate(actorsAndRates);
  await gm.evaluate(seedStatistics, witcherRecords(seed));
  const view = await viewStatistics(payer, 412);
  await separateRewards(view, info);
  const totals = view.locator(".invoices-tender-totals");
  await chooseDisplay(view, "Convert to Crowns");
  await expect(totals).toContainText("192 Crowns");
  await expect(totals).toContainText("6 Courier Seals");
  await expect(view.locator(".invoices-payment-breakdown li strong")).toHaveText(["128", "64"]);
  await expect(view.locator("[data-timeline-plot] li span")).toHaveText([
    "16",
    "32",
    "0",
    "48",
    "24",
    "16",
    "56",
  ]);
  await captureStatistics(view, info.outputPath("witcher-crowns-412.png"));
  await checkConvertedShare(view);
  await checkRateBoard(gm, info);
  await expect(totals).toContainText("64 Crowns");
  await payer.reload();
  await payer.waitForFunction(() => game.ready && canvas.ready);
  const reopened = await viewStatistics(payer, 412);
  await expect(reopened.locator("[data-display-toggle]")).toContainText("Convert to Crowns");
}

export async function localizedWitcherStatistics(gm, info) {
  const seed = await gm.evaluate(actorsAndRates);
  const records = witcherRecords(seed);
  records[0].snapshot.rewards.push({
    kind: "actor",
    path: "system.currency.falsecoin",
    label: "False coin",
    amount: 1,
  });
  await gm.evaluate(seedStatistics, records);
  await gm.evaluate(async () => {
    await game.settings.set("adventurers-ledger", "paymentCurrencies", {});
    await game.settings.set("core", "language", "ru");
  });
  await gm.reload({ waitUntil: "domcontentloaded" });
  await gm.waitForFunction(() => game.ready && game.i18n.lang === "ru" && canvas.ready);
  await gm.locator("[data-invoice-manager]").click();
  const controls = gm.locator("[data-pane-controls]:visible").first();
  await controls.locator('[data-pane-destination][value="currencies"]').click();
  const currencyList = gm.locator('[data-manager-panel="currencies"]:visible');
  await expect(currencyList.getByText("Крона · Минимум 0.5", { exact: true })).toBeVisible();
  await expect(currencyList.getByText("Флорен · Минимум 0.25", { exact: true })).toBeVisible();
  await controls.locator('[data-pane-destination][value="statistics"]').click();
  await checkLocalizedLabels(gm.locator('[data-manager-panel="statistics"]:visible'), info);
}

async function checkLocalizedLabels(view, info) {
  await view.getByRole("radio", { name: "Награды", exact: true }).check();
  const totals = view.locator(".invoices-tender-totals");
  await expect(totals).toContainText("48 Крона");
  await expect(totals).toContainText("48 Флорен");
  await expect(totals).toContainText("1 Фальшивая монета");
  await expect(totals).toContainText("6 Courier Seals");
  const search = view.getByRole("searchbox", { name: "Поиск средств" });
  await search.fill("флор");
  await view.getByRole("button", { name: "Флорен", exact: true }).click();
  await expect(view.locator(".invoices-payment-timeline header p")).toHaveText("Флорен");
  await expect(view.locator(".invoices-statistics-share li strong").first()).toContainText(
    "Флорен",
  );
  await captureStatistics(view, info.outputPath("witcher-statistics-ru.png"));
}
