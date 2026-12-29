import { expect } from "@playwright/test";
const dailyGold = [
  [2, 4, 0, 6, 3, 2, 7],
  [1, 4, 0, 6, 2, 2, 3],
];
const categories = [
  ["Lodging", "#eab86f", "icons/svg/house.svg"],
  ["Guild", "#ab9ae8", "icons/svg/book.svg"],
  ["Travel", "#6ac7c0", "icons/svg/wing.svg"],
  ["", "", ""],
];

function allocatePayments(balances, gold, seals) {
  let remaining = gold;
  return balances
    .map((balance, day) => {
      const amount = Math.min(balance, remaining);
      remaining -= amount;
      balances[day] -= amount;
      return { day, amounts: [amount, day === 6 ? seals : 0] };
    })
    .filter((payment) => payment.amounts.some(Boolean));
}

export function recordsFor(seed, userIndex) {
  const balances = [...dailyGold[userIndex]];
  const gold = userIndex ? [8, 5, 3, 2] : [10, 7, 5, 2];
  const seals = userIndex ? [3, 1, 0, 1] : [1, 1, 1, 0];
  return categories.map(([name, color, image], index) => {
    const payments = allocatePayments(balances, gold[index], seals[index]);
    const snapshot = {
      version: 7,
      actorId: seed.actorId,
      actorName: "Cora",
      recipientId: userIndex ? seed.bystanderId : seed.payerId,
      recipientName: userIndex ? "Bystander" : "Payer",
      category: name ? { id: name, name, color, image } : null,
      lines: [
        { kind: "actor", label: "Gold", path: "system.currency.gp", amount: gold[index] },
        {
          kind: "item",
          label: "Courier Seals",
          amount: seals[index],
          path: "system.quantity",
          match: { type: "source", value: "Item.GuildCourierSeals" },
          icon: "icons/sundries/scrolls/scroll-bound-gold.webp",
        },
      ],
      rewards: [{ kind: "actor", label: "Gold", path: "system.currency.gp", amount: index + 1 }],
      rewardRelease: "onFulfillment",
    };
    return { snapshot, payments };
  });
}

export async function seedStatistics(records) {
  const { createVault } = await import(
    "/modules/adventurers-ledger/scripts/infrastructure/persistence/invoice-vault.js"
  );
  const { saveInvoice } = await import(
    "/modules/adventurers-ledger/scripts/infrastructure/persistence/foundry-invoices.js"
  );
  const vault = createVault();
  for (const { snapshot, payments } of records) {
    const events = payments.map(({ day }, index) => ({
      type: index === payments.length - 1 ? "fulfilled" : "partiallyFulfilled",
      timestamp: payments[index].timestamp ?? Date.now(),
      worldSeconds: game.time.worldTime - (6 - day) * 86400,
    }));
    const contributions = payments.map(({ amounts }) => ({ amounts }));
    await saveInvoice(
      "Statistics fixture",
      await vault.encode({
        snapshot,
        status: "paid",
        contributions,
        history: { version: 1, events },
      }),
    );
  }
}

export async function openStatisticsPlayer(gm, open) {
  const payer = await open("Payer");
  await gm.waitForFunction(
    () =>
      Object.keys(
        game.users
          .find((user) => user.name === "Payer")
          .getFlag("adventurers-ledger", "publicKeys") ?? {},
      ).length > 0,
  );
  return payer;
}

export async function captureStatistics(locator, path) {
  await expect(async () => {
    await locator.screenshot({ path, timeout: 4000 });
  }).toPass({ timeout: 15000 });
}
