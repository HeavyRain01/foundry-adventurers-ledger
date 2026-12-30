import { mixedOffer, splitAmount, shortageMessage } from "../currencies/converted-amount.js";
import { coinStep, spendable } from "../../core/denominations.js";
import { compactLootLabel } from "./loot-results.js";
import { canChangeLoot } from "../../domains/transactions/shared/loot/party-loot-core.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";

function currencySlider(line, quantity, balance) {
  const available = line.reward ? line.amount : Math.min(line.amount, Number(balance) || 0);
  const fractional = line.precision && (line.precision !== 2 || available < 1);
  const max = fractional
    ? Math.max(0, spendable(available, line.precision))
    : Math.max(0, Math.floor(available));

  return {
    disabled: max === 0,
    max,
    step: fractional ? coinStep(line.precision) : 1,
    value: Math.min(max, fractional ? quantity : Math.round(quantity)),
    middle: fractional
      ? Number(
          (
            Math.floor(Math.round(max / coinStep(line.precision)) / 2) * coinStep(line.precision)
          ).toFixed(2),
        )
      : Math.floor(max / 2),
    percent: Number(((100 * quantity) / line.amount).toFixed(2)) + "%",
  };
}

function offer(line, row) {
  const amount = row.amounts[line.index];
  const balance = row.lines[line.index].balance;
  const short = !line.reward && amount > Number(balance === "—" ? 0 : balance);
  const hint = line.reward
    ? translate("Split.Of", { amount: line.amount })
    : translate("Shared.Available", { amount: balance + (line.coin ? " " + line.label : "") });
  const shortage =
    short &&
    translate("InvoiceShort", { amount: Number((amount - (Number(balance) || 0)).toFixed(2)) });

  return offerDetails(line, row, { value: amount, balance, short, hint, shortage });
}

function offerDetails(line, row, summary) {
  const { value: amount, balance } = summary;
  const locked = line.locked && !amount;
  const claim = line.reward && line.amount === 1;

  return {
    ...line,
    ...summary,
    slider: line.coin && currencySlider(line, amount, balance),
    claim,
    step: coinStep(line.precision),
    labelAction: translate(amount ? "Split.Release" : "Split.Take", { name: row.actorName }),
    noMore:
      locked ||
      amount >= line.amount ||
      (!claim && !line.remaining) ||
      (!line.reward && !(balance > amount)),
  };
}

function recipientsFor(pool, actors) {
  if (!pool?.copy) return actors.filter((actor) => actor.value);

  const claims = pool.winner
    ? [pool.winner]
    : pool.answers.filter((answer) => answer.amount).map((answer) => answer.actorId);
  const recipients = new Set(claims);

  return actors.filter((actor) => recipients.has(actor.actorId));
}

function itemLabel(line, pool) {
  return compactLootLabel(line, pool?.copy ?? pool?.rolling?.copy);
}

function outcome(pool, actors, settled = false) {
  if (pool?.rolling) return translate("Shared.Round", { number: pool.rolling.round });

  const recipients = recipientsFor(pool, actors);
  const names = recipients
    .map(({ name, value: quantity }) =>
      !pool?.copy && quantity > 1 ? name + " × " + quantity : name,
    )
    .join(", ");

  if ((pool?.closed || settled) && names) return translate("Shared.Winner") + " · " + names;

  const claim = names && translate("Split.Claimant", { name: names });

  if (pool && pool.answers.length < actors.length) {
    const progress = translate("Split.CopyAnswers", {
      count: pool.answers.length,
      total: actors.length,
    });

    return recipients.length === 1 ? claim + " · " + progress : progress;
  }

  return claim || translate("Split.Unclaimed");
}

export function lootDistribution(sides, status) {
  const lines = sides.find((side) => side.reward)?.lines ?? [];
  const settled = status === "paid";

  return lines
    .filter((line) => !line.coin)
    .flatMap((line) =>
      (line.pools?.length ? line.pools : [null]).map((pool) => {
        const label = itemLabel(line, pool);

        return {
          index: line.index,
          icon: line.icon,
          label,
          source: line.source,
          entity: line.entity && { ...line.entity, label },
          copy: pool?.copy,
          winner: !!pool?.closed || (settled && recipientsFor(pool, line.values).length > 0),
          result: outcome(pool, line.values, settled),
        };
      }),
    );
}

function itemChoices(line, row) {
  if (!line.pools?.length) return [line];

  return line.pools.map((pool) => ({
    ...line,
    copy: pool.copy,
    label: itemLabel(line, pool),
    individual: !!pool.copy || line.amount === 1,
    copyStatus: (pool.copy || line.amount === 1) && outcome(pool, line.values),
    value: pool.copy ? Number(pool.winner === row.actorId) : line.value,
    loot: choice(pool, row, line),
  }));
}

function bulkChoices(items) {
  const open = items.filter((item) => item.loot?.editable);

  if (open.length < 2) return null;

  return {
    need: open.every(({ loot, amount }) => loot.need && (!loot.stack || loot.amount === amount)),
    pass: open.every(({ loot }) => loot.passed),
  };
}

export function actorEditors(side, own, balanceLocked) {
  return own.map((row) => {
    const fields = side.lines.map((line) => offer(line, row));
    const coins = fields
      .filter((line) => line.coin)
      .map((line) => mixedOffer(line, side.exchange, row));
    const items = fields.filter((line) => !line.coin).flatMap((line) => itemChoices(line, row));

    return {
      ...row,
      coins,
      items,
      bulk: bulkChoices(items),
      reward: side.reward,
      balanceLocked,
      single: coins.length === 1,
      invalid: fields.find((line) => line.short),
    };
  });
}

export function balanceHint(side) {
  const gaps = side.lines.filter((line) => line.unbalanced && !line.pools?.length);

  if (!gaps.length) return "";

  const short = side.reward ? "UnclaimedAmount" : "Missing";
  const over = side.reward ? "OverAssigned" : "Overpaid";
  const messages = gaps.map((line) =>
    translate(
      "Split." + (line.excess ? over : short),
      splitAmount(side.exchange, line, line.excess || line.remaining),
    ).trim(),
  );

  return side.label + " · " + messages.join("  •  ");
}

export function invalidMessage(editors, exchange) {
  const row = editors.find((editor) => editor.invalid);

  if (!row) return "";

  return shortageMessage(
    row.actorName,
    exchange,
    row.invalid,
    row.invalid.value,
    row.invalid.balance,
  );
}

function choice(pool, row, line) {
  const own = pool.answers.find((entry) => entry.actorId === row.actorId);
  const roll = pool.rolling?.entries.find((entry) => entry.actorId === row.actorId);

  return {
    need: own?.amount > 0,
    passed: own?.amount === 0,
    amount: own?.amount || 1,
    stack: !pool.copy && line.amount > 1,
    closed: pool.closed,
    editable: canChangeLoot(pool),
    rolling: !!pool.rolling,
    canRoll: roll && roll.score === undefined,
    score: roll?.score,
    ticket: pool.rolling?.ticket,
    copy: pool.rolling?.copy,
    round: pool.rolling?.round,
    count: pool.answers.length,
    total: line.values.length,
  };
}
