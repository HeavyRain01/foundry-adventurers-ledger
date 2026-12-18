import { planContribution } from "./contribution-core.js";
import { planPayment, resourceBalance } from "./payment-core.js";
import { planFulfillment, rewardLines } from "./reward-core.js";

function retry(finish, status) {
  return finish(status, { retryKey: crypto.randomUUID(), payment: null });
}

function invalidWrite(repository, actor, steps, rewards, current) {
  const plannedBalances = new Map();
  for (const step of steps) {
    const key = step.kind === "item" ? `item:${step.itemId}` : step.path;
    const prior = step.kind === "create" ? undefined : plannedBalances.get(key);
    if (
      (prior ?? resourceBalance(step, current)) !== step.before ||
      (step.before !== step.after && !repository.canApplyPayment(actor, [step], rewards))
    ) {
      return step.kind === "create" || step.includesReward ? "invalidReward" : "invalidCurrency";
    }
    if (step.kind !== "create") plannedBalances.set(key, step.after);
  }
  return null;
}

export function canFinalizePayment(invoice, response) {
  const payment = invoice.payment;
  return (
    invoice.status === "processing" &&
    invoice.responseId === response.messageId &&
    Array.isArray(payment?.steps) &&
    payment.confirmed === payment.steps.length
  );
}

export function finalizePayment(invoice, payment, finish, recovered = false) {
  const { amounts, steps, confirmed } = payment;
  const contribution = planContribution(invoice, amounts);
  if (!contribution) throw Error("Could not confirm the recorded payment selection.");
  return finish(
    contribution.final ? "paid" : "partial",
    {
      payment: { steps, confirmed },
      ...(amounts && { contributions: [...(invoice.contributions ?? []), { amounts }] }),
      ...(!contribution.final && { retryKey: crypto.randomUUID() }),
    },
    recovered,
  );
}

async function fulfill(repository, actor, recipient, payment, rewards, invoice, finish) {
  for (const step of payment.steps) {
    if (!repository.isAuthority() || !repository.owns(repository.actor(actor.id), recipient))
      return;
    const current = repository.paymentState(actor);
    if (
      resourceBalance(step, current) !== step.before ||
      !(await repository.applyStep(actor, step, rewards))
    ) {
      throw Error("Payment write could not be confirmed.");
    }
    payment.confirmed++;
    if (!(await finish("processing", { payment }))) return;
  }
  if (repository.isAuthority()) await finalizePayment(invoice, payment, finish);
}

function preparePayment(repository, plannedActor, contribution, rewards) {
  const initial = repository.paymentState(plannedActor);
  const charge = planPayment(initial, contribution.lines);
  if (charge.status) return charge;
  const plan = planFulfillment(
    initial,
    charge,
    rewards,
    () => crypto.randomUUID().replaceAll("-", "").slice(0, 16),
    contribution.amounts !== undefined,
  );
  if (plan.status) return plan;
  const status = invalidWrite(repository, plannedActor, plan.steps, rewards, initial);
  return status ? { status } : plan;
}

export async function pay(
  repository,
  { actor: plannedActor, recipient, invoice, response, finish },
) {
  const contribution = planContribution(invoice, response.amounts);
  if (!contribution) return retry(finish, "invalidContribution");
  const rewards = contribution.final ? rewardLines(invoice.snapshot) : [];
  const plan = preparePayment(repository, plannedActor, contribution, rewards);
  if (plan.status) return retry(finish, plan.status);
  const payment = {
    steps: plan.steps.filter((step) => step.before !== step.after),
    confirmed: 0,
    ...(contribution.amounts && { amounts: contribution.amounts }),
  };
  const reservation = await repository.read(await finish("processing", { payment }));
  if (reservation?.status !== "processing" || !repository.isAuthority()) return;
  const actor = repository.actor(plannedActor.id);
  if (!repository.owns(actor, recipient)) return finish("ineligible", { payment: null });
  const currentError = invalidWrite(
    repository,
    actor,
    plan.steps,
    rewards,
    repository.paymentState(actor),
  );
  if (currentError) return retry(finish, currentError);
  return fulfill(repository, actor, recipient, payment, rewards, invoice, finish);
}
