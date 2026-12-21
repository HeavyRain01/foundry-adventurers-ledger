import { proxyControls } from "./party-management.js";
import { isCoin } from "../invoices/shared-quote-core.js";
import { lineIcon } from "./recipient-invoice.js";
import { actorEditors, invalidMessage } from "./party-editors.js";
import { refs, partyTotals, tableSummary } from "./party-totals.js";
import { translate } from "./dialogs.js";

const splitLabel = (key, values) => translate("Split." + key, values);
function actorRow(record, row) {
  const player = game.users.get(row.recipientId);
  const proxy = record.proxies?.find((entry) => entry.recipientId === row.recipientId);
  const vote = record.votes.includes(row.recipientId);
  const name = player?.name ?? row.recipientName;
  const status = proxy
    ? splitLabel("ByGM")
    : vote
      ? splitLabel("Approved")
      : player?.active
        ? splitLabel("Waiting")
        : splitLabel("Offline");
  return {
    ...row,
    amounts: record.shares.find((share) => share.actorId === row.actorId).amounts,
    actorLink: game.actors.get(row.actorId)?.visible,
    image: game.actors.get(row.actorId)?.img || "icons/svg/mystery-man.svg",
    name,
    proxy,
    vote,
    status: record.status === "paid" ? translate("Shared.paid") : status,
  };
}

function priceLine(record, line, index, actors) {
  const reward = index >= record.snapshot.lines.length;
  const coin = isCoin(line);
  const actor = actors.find((actor) => actor.own);
  const values = actors.map((row) => ({
    value: row.amounts[index],
    own: row.own,
    actorId: row.actorId,
    name: row.actorName,
  }));
  const assigned = Number(values.reduce((sum, cell) => sum + cell.value, 0).toFixed(2));
  const total = assigned === line.amount ? assigned : assigned + "/" + line.amount;
  return {
    ...line,
    index,
    coin,
    reward,
    values,
    assigned,
    total,
    unbalanced: assigned !== line.amount,
    pools: record.loot?.filter((pool) => pool.index === index),
    locked: record.awards.some((award) => award.index === index),
    icon: lineIcon(line, game.actors.get(actor?.actorId)),
    source: !coin && (reward ? line.sourceId : line.match?.type === "source" && line.match.value),
  };
}

function sideRows(record, context, actors) {
  const owned = actors.filter((actor) => actor.own);
  const lines = context.lines.map((line, index) => priceLine(record, line, index, actors));
  return [false, true]
    .map((reward) => {
      const terms = lines.filter((line) => line.reward === reward);
      const side = {
        reward,
        key: reward ? "rewards" : "price",
        label: splitLabel(reward ? "Rewards" : "Price"),
        heading: splitLabel(reward ? "Receives" : "Pays"),
        lines: terms,
      };
      const editors = context.pending ? actorEditors(side, owned) : [];
      const problem = terms.find((line) => line.unbalanced);
      const gap =
        problem &&
        translate(problem.excess ? "Shared.Excess" : "Shared.Left", {
          amount: problem.excess || problem.remaining,
        });
      return {
        ...side,
        editors,
        issue: invalidMessage(editors) || (problem && problem.label + " · " + gap),
      };
    })
    .filter((side) => side.lines.length);
}

function navigation(sides, context, view) {
  const mixed = sides.length === 2;
  const step = !context.pending
    ? "review"
    : (view.step ?? (context.editing ? sides[0].key : "review"));
  const selected = sides.find((section) => section.key === step);
  const tabs =
    mixed &&
    context.pending &&
    [...sides, { key: "review", label: splitLabel("Review") }].map((section, index) => ({
      ...section,
      current: section.key === step,
      number: index + 1,
      done: !section.issue && index < (step === "review" ? 2 : step === "price" ? 0 : 1),
      issue: section.issue,
    }));
  return {
    step,
    mixed,
    tabs,
    selected,
    visible: selected ? [selected] : sides,
    back: context.editing && tabs && step !== "price" && (step === "review" ? "rewards" : "price"),
    next: context.editing && tabs && selected && (step === "price" ? "rewards" : "review"),
  };
}

function feedback(record, context, nav, view) {
  if (record.automaticSettlement && record.status === "settling") return splitLabel("Settling");
  if (!context.pending) return context.stageLabel;
  if (context.stage === "choosing" || context.stage === "rolling")
    return context.stageLabel + " · " + splitLabel("LootWait", { names: context.targets });
  if (view.proxy)
    return splitLabel(
      !view.preview && record.votes.length + 1 === record.snapshot.approvers.length
        ? "LastProxy"
        : "ProxyHint",
    );
  if (context.stage === "finalize") return splitLabel(view.preview ? "PreviewComplete" : "Ready");
  if (context.approved || context.gm) return context.awaiting;
  const automatic = !view.preview && context.stage === "approval" && !nav.next;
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

function currentFeedback(record, context, nav, view) {
  if (!context.pending || (nav.step !== "price" && ["choosing", "rolling"].includes(context.stage)))
    return feedback(record, context, nav, view);
  return (
    nav.selected?.issue ||
    (!nav.selected && nav.visible.find((side) => side.issue)?.issue) ||
    feedback(record, context, nav, view)
  );
}

export function partyInvoice(record, context, viewer, view) {
  const { snapshot } = record;
  const actors = context.rows
    .map((row) => actorRow(record, row))
    .sort((first, second) => Number(second.own) - Number(first.own));
  const sides = sideRows(record, context, actors);
  const editing =
    context.pending && !context.gm && (!context.approved || (!!view.actingFor && !view.preview));
  const nav = navigation(sides, { ...context, editing }, view);
  const controls = proxyControls(context, actors, view, record, nav);
  return {
    ...allocationDetails(nav, actors, editing, record),
    ...controls,
    sides,
    editing,
    actors,
    ...details(snapshot, context, viewer, record),
    blocked:
      context.stage !== "approval" || sides.some((side) => side.issue) || !context.own.length,
    feedback: controls.problem || currentFeedback(record, context, nav, view),
    allowFinalize:
      !view.preview && context.stage === "finalize" && (context.gm || context.finalize),
  };
}
function allocationDetails(nav, actors, editing, record) {
  const term = nav.visible[0].lines[0];
  const bill = nav.visible.length === 1 && nav.visible[0].lines.length === 1 && term.coin;
  return {
    ...nav,
    ...partyTotals(nav.visible, actors),
    term,
    ...tableSummary(actors, term, editing, nav, record.votes.length),
    simple: bill,
  };
}
