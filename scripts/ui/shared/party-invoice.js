import { SharedStatus } from "../../domains/transactions/shared/shared-options-core.js";
import { partyWallets, tokens } from "../currencies/wallet-payment.js";
import { fundsIssue, proxyControls } from "./party-management.js";
import { isCoin, TENDER_MATCH } from "../../domains/currencies/tenders/tender-core.js";
import { lineIcon } from "../currencies/line-icon.js";
import { actorEditors, invalidMessage, lootDistribution, balanceHint } from "./party-editors.js";
import { pendingLoot } from "./loot-results.js";
import { refs, tableSummary, shareValues } from "./party-totals.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";

import { partyTipContext } from "../currencies/payment-tip.js";

const splitLabel = (key, values) => translate("Split." + key, values);
const joinHints = (messages) => messages.filter(Boolean).join("  •  ");

function actorRow(record, row) {
  const player = game.users.get(row.recipientId);
  const proxy = record.proxies?.find((entry) => entry.recipientId === row.recipientId);
  const vote = record.votes.includes(row.recipientId);
  let status = splitLabel(player?.active ? "Waiting" : "Offline");

  if (vote || proxy) status = splitLabel(proxy ? "ByGM" : "Approved");

  return {
    ...row,
    amounts: record.shares.find((share) => share.actorId === row.actorId).amounts,
    actorLink: game.actors.get(row.actorId)?.visible,
    image: game.actors.get(row.actorId)?.img || "icons/svg/mystery-man.svg",
    name: player?.name ?? row.recipientName,
    proxy,
    vote,
    status: record.status === "paid" ? translate("Shared.paid") : status,
  };
}

export function partyLine(record, line, index, actors) {
  const reward = index >= record.snapshot.lines.length;
  const coin = isCoin(line);
  const values = shareValues(actors, index);
  const assigned = Number(values.reduce((sum, cell) => sum + cell.value, 0).toFixed(2));
  const delivered = record.status === "paid" && reward;
  const unbalanced = !delivered && !line.tip && assigned !== line.amount;

  return {
    ...line,
    index,
    coin,
    reward,
    values,
    assigned,
    total: unbalanced ? assigned + "/" + line.amount : assigned,
    unbalanced,
    displayAmount: delivered ? assigned : line.amount,
    pools: record.loot?.filter((pool) => pool.index === index),
    locked: record.awards?.some((award) => award.index === index),
    icon: lineIcon(line, game.actors.get(actors.find((actor) => actor.own)?.actorId)),
    estimated: line.estimated || line.quoted?.some((part) => part.estimated),
    quotedTokens: line.quoted && tokens(line.quoted),
    source:
      !coin &&
      (reward ? line.sourceId : line.match?.type === TENDER_MATCH.SOURCE && line.match.value),
  };
}

function sideFeedback(side, editors, issue, rows) {
  const hints = rows.map(({ player, action, items }) =>
    [player, action, items].filter(Boolean).join(" · "),
  );
  const message = joinHints([issue, balanceHint(side)]);
  const attention = [message, ...hints].filter(Boolean).join("\n");

  return { ...side, editors, issue, message, pendingLoot: rows, attention };
}

function sideRows(record, context, actors) {
  const owned = actors.filter((actor) => actor.own);
  const lines = context.lines.map((line, index) => partyLine(record, line, index, actors));

  return [false, true]
    .map((reward) => {
      const terms = lines.filter((line) => line.reward === reward);
      const side = {
        reward,
        exchange: record.snapshot.exchange,
        key: reward ? "rewards" : "price",
        label: splitLabel(reward ? "Rewards" : "Price"),
        heading: splitLabel(reward ? "Receives" : "Pays"),
        lines: terms,
      };
      const editors = context.pending
        ? actorEditors(side, owned, !!record.autoBalance && !game.user.isGM)
        : [];
      const shortage = !reward && context.gm && terms.length && fundsIssue(record);
      const issue = shortage || invalidMessage(editors, side.exchange);
      const rows = reward && context.pending ? pendingLoot(terms, actors, record.rolls) : [];

      return sideFeedback(side, editors, issue, rows);
    })
    .filter((side) => side.lines.length);
}

function navigation(sides, context, view) {
  const mixed = sides.length === 2;
  const step = !context.pending
    ? "review"
    : (view.step ?? (context.editing ? sides[0].key : "review"));
  const selected = sides.find((section) => section.key === step);
  const visible = selected ? [selected] : sides;
  const tabs =
    mixed &&
    context.pending &&
    [...sides, { key: "review", label: splitLabel("Review") }].map((section, index) => ({
      ...section,
      current: section.key === step,
      number: index + 1,
      done: !section.attention && index < (step === "review" ? 2 : step === "price" ? 0 : 1),
    }));

  return {
    step,
    mixed,
    tabs,
    selected,
    visible,
    pendingLoot: visible.flatMap((side) => side.pendingLoot),
    message: joinHints(visible.map((side) => side.message)),
    attention: context.pending && joinHints(visible.map((side) => side.attention)),
    back: context.editing && tabs && step !== "price" && (step === "review" ? "rewards" : "price"),
    next: context.editing && tabs && selected && (step === "price" ? "rewards" : "review"),
  };
}

function feedback(record, context, nav, view) {
  if (record.automaticSettlement && record.status === SharedStatus.SETTLING)
    return splitLabel("Settling");
  if (!context.pending) return context.stageLabel;

  const last = !view.preview && record.votes.length + 1 === record.snapshot.approvers.length;
  const proxy = view.proxy && splitLabel(last ? "LastProxy" : "ProxyHint");
  const automatic = !view.preview && context.stage === "approval" && !nav.next;

  if (nav.attention) {
    const unclaimed =
      context.stage === "approval" && nav.visible.some((side) => side.reward && side.attention);
    const notice =
      proxy || (automatic && !context.gm && !context.approved && splitLabel("Automatic"));

    return joinHints([nav.message, unclaimed && splitLabel("SkipUnclaimed"), notice]);
  }
  if (proxy) return proxy;
  if (context.stage === "finalize") return splitLabel(view.preview ? "PreviewComplete" : "Ready");
  if (context.gm && context.stage === "approval") return context.votes;
  if (context.approved || context.gm) return context.awaiting;
  if (record.autoBalance && !game.user.isGM && !automatic) return "";
  if (record.changedActor && record.changedActor !== view.lastEdit && !record.votes.length) {
    const name = context.rows.find((row) => row.actorId === record.changedActor)?.actorName;
    const changed = splitLabel(record.adjustedBy ? "GMChanged" : "Changed", { name });

    return automatic ? changed + " " + splitLabel("Automatic") : changed;
  }
  if (automatic) return splitLabel("Automatic");
  if (!nav.mixed && !nav.visible[0].lines.some((line) => line.coin)) return splitLabel("ItemHint");
  if (nav.next) return splitLabel(nav.next === "review" ? "ReviewHint" : "NextHint");

  return splitLabel(nav.mixed ? "Whole" : "EditHint");
}

function details(snapshot, context, viewer, record) {
  return {
    references: refs(snapshot, viewer),
    autoBalance: !!record.autoBalance && !context.preview && context.pending,
    kind: snapshot.catalog
      ? splitLabel("ServiceInvoice")
      : context.bill && snapshot.rewards.length
        ? splitLabel("Exchange")
        : translate(context.bill ? "Shared.Bill" : "Shared.Loot"),
    ownTitle: context.gm ? splitLabel("GM") : splitLabel("For", { name: context.mine }),
    voteCount: splitLabel("Votes", {
      count: record.votes.length,
      total: snapshot.approvers.length,
    }),
    revision: record.revision,
  };
}

function orderedActors(record, context) {
  return context.rows
    .map((row) => actorRow(record, row))
    .sort((first, second) => Number(second.own) - Number(first.own));
}

export function partyInvoice(record, context, viewer, view) {
  const actors = orderedActors(record, context);
  const sides = sideRows(record, context, actors);
  const editing =
    context.pending && !context.gm && (!context.approved || (!!view.actingFor && !view.preview));
  const nav = navigation(sides, { ...context, editing }, view);
  const wallets = partyWallets(record, actors, nav);
  const controls = proxyControls(context, actors, view, record, nav);

  return {
    ...nav,
    ...partyTipContext(record, context, sides),
    wallets,
    loot: lootDistribution(nav.visible, record.status),
    ...tableSummary(actors, nav.visible, editing, record.votes.length),
    ...controls,
    sides,
    editing,
    actors,
    ...details(record.snapshot, context, viewer, record),
    blocked:
      context.stage !== "approval" ||
      wallets.some((wallet) => wallet.error) ||
      sides.some((side) => side.issue) ||
      !context.own.length,
    feedback: controls.problem || feedback(record, context, nav, view),
    allowFinalize:
      !view.preview && context.stage === "finalize" && (context.gm || context.finalize),
  };
}
