import { copyLabel } from "./loot-results.js";
import { canChangeLoot } from "../invoices/party-loot-core.js";
import { sliderAmount } from "../invoices/party-split-core.js";
import { translate } from "./dialogs.js";

function sliderPosition(coins, ratio) {
  const ideal = Math.round(100 * ratio);
  // Several adjacent percentages can round to the same quantities.
  for (let distance = 0; distance <= 100; distance++) {
    for (const candidate of [ideal - distance, ideal + distance]) {
      if (candidate < 0 || candidate > 100) continue;
      if (coins.every((line) => sliderAmount(line, candidate, 100) === line.value))
        return candidate;
    }
  }
  return ideal;
}
function percentage(coins) {
  const largest = coins.reduce((first, second) => (first.max > second.max ? first : second));
  const ratio = largest.value / largest.amount;
  const position =
    coins.length === 1
      ? Math.min(largest.max, Math.round(largest.value))
      : sliderPosition(coins, ratio);
  const max = coins.length === 1 ? largest.max : 100;
  const custom =
    coins.length > 1 && coins.some((line) => sliderAmount(line, position, max) !== line.value);
  return {
    custom,
    disabled: coins.every((line) => !line.max || line.empty),
    max,
    value: position,
    last: max,
    middle: Math.floor(max / 2),
    percent: custom
      ? translate("Split.Custom")
      : Number((100 * (coins.length === 1 ? ratio : position / max)).toFixed(2)) + "%",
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
    empty: !line.reward && !(Number(balance) > 0),

    claim,
    max: Math.floor(line.amount),
    step: line.precision ? 0.01 : 1,
    labelAction: translate(amount ? "Split.Release" : "Split.Take", { name: row.actorName }),
    noMore:
      locked ||
      amount >= line.amount ||
      (!claim && !line.remaining) ||
      (!line.reward && !(balance > amount)),
  };
}

function copyStatus(pool, actors) {
  const name = (actorId) => actors.find((actor) => actor.actorId === actorId)?.name;
  if (pool.closed) {
    const winner = pool.winner ? name(pool.winner) : actors.find((actor) => actor.value)?.name;
    return translate("Shared.Winner") + " · " + winner;
  }
  if (pool.rolling) return translate("Shared.Round", { number: pool.rolling.round });
  if (pool.answers.length < actors.length)
    return translate("Split.CopyAnswers", { count: pool.answers.length, total: actors.length });
  const claim = pool.answers.find((answer) => answer.amount);
  return claim
    ? translate("Split.Claimant", { name: name(claim.actorId) })
    : translate("Split.Unclaimed");
}

function itemChoices(line, row) {
  if (!line.pools?.length) return [line];
  return line.pools.map((pool) => ({
    ...line,
    copy: pool.copy,
    copyLabel: copyLabel(pool.copy, line.amount),
    individual: !!pool.copy || line.amount === 1,
    copyStatus: (pool.copy || line.amount === 1) && copyStatus(pool, line.values),
    value: pool.copy ? Number(pool.winner === row.actorId) : line.value,
    loot: choice(pool, row, line),
  }));
}

export function actorEditors(side, own) {
  return own.map((row) => {
    const fields = side.lines.map((line) => offer(line, row));
    const coins = fields.filter((line) => line.coin);
    const items = fields.filter((line) => !line.coin).flatMap((line) => itemChoices(line, row));
    return {
      ...row,
      coins,
      items,
      reward: side.reward,
      single: coins.length === 1,
      invalid: fields.find((line) => line.short),
      slider: coins.length && percentage(coins),
    };
  });
}

export function invalidMessage(editors) {
  const row = editors.find((editor) => editor.invalid);
  if (!row) return "";
  return translate("Split.Shortage", {
    actor: row.actorName,
    unit: row.invalid.label,
    amount: row.invalid.value,
    available: row.invalid.balance,
  });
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
