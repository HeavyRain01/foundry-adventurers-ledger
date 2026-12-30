import { SharedStatus } from "../../domains/transactions/shared/shared-options-core.js";
import { resourceBalance } from "../../domains/transactions/settlement/payment-core.js";

async function lockedActors(repository, ids, task) {
  if (!ids.length) return task();

  const [actorId, ...rest] = ids;

  await repository.withActorLock(actorId, () => lockedActors(repository, rest, task));
}

function nextWrite(record) {
  for (const reward of [false, true]) {
    for (const plan of record.plans) {
      const index = plan.steps.findIndex(
        (step) =>
          !step.confirmed && Boolean(step.includesReward || step.kind === "create") === reward,
      );

      if (index >= 0) return { plan, index, step: plan.steps[index] };
    }
  }
}

async function currentBalance(repository, plan, step) {
  const actor = await repository.freshActor(plan.actorId);

  if (!actor || !repository.owns(actor, repository.user(plan.recipientId))) return null;

  return resourceBalance(step, repository.paymentState(actor));
}

async function persist(repository, record, status) {
  const revision = record.revision;

  record.revision++;
  record.status = status;
  if (!(await repository.saveShared(record, revision)))
    throw Error("Shared settlement revision changed");
}

function confirmStep(repository, record, { plan, step }) {
  step.confirmed = { timestamp: Date.now(), gameTime: repository.captureGameTime() };
  record.movements ??= [];

  const { actorId, recipientId } = plan;

  record.movements.push({
    actorId,
    recipientId,
    ...step.confirmed,
    allocations: step.allocations,
    complete: plan.steps.every((row) => row.confirmed),
  });
  delete record.activeWrite;
}

async function perform(repository, record, { plan, step, index }) {
  if ((await currentBalance(repository, plan, step)) !== step.before) return false;

  const actor = repository.actor(plan.actorId);

  if (!repository.canApplyPayment(actor, [step], plan.rewards)) return false;
  record.activeWrite = { actorId: plan.actorId, index };
  await persist(repository, record, SharedStatus.SETTLING);
  if ((await currentBalance(repository, plan, step)) !== step.before || !repository.isAuthority())
    return false;
  if (!(await repository.applyStep(actor, step, plan.rewards))) return false;
  if ((await currentBalance(repository, plan, step)) !== step.after) return false;
  confirmStep(repository, record, { plan, step });

  return true;
}

function chainedBalances(steps, state) {
  const expected = new Map();

  for (const step of steps) {
    const key = JSON.stringify([step.kind, step.path, step.itemId, step.documentId]);
    const before = expected.get(key) ?? resourceBalance(step, state);

    if (before !== step.before) return false;
    expected.set(key, step.after);
  }

  return true;
}

async function validateBatch(repository, record) {
  if (!(await repository.verifySources(record))) return false;
  for (const share of record.shares) {
    if (!repository.owns(repository.actor(share.actorId), repository.user(share.recipientId)))
      return false;
  }
  for (const plan of record.plans) {
    const actor = await repository.freshActor(plan.actorId);
    const steps = plan.steps.filter((step) => !step.confirmed);

    if (!actor || !repository.canApplyPayment(actor, steps, plan.rewards)) return false;

    const state = repository.paymentState(actor);

    if (!chainedBalances(steps, state)) return false;
  }

  return repository.isAuthority();
}

async function settle(repository, record) {
  if (record.activeWrite || !(await validateBatch(repository, record)))
    return persist(repository, record, "review");
  for (let write = nextWrite(record); write; write = nextWrite(record)) {
    if (!(await perform(repository, record, write))) return persist(repository, record, "review");
    await persist(repository, record, SharedStatus.SETTLING);
  }
  await persist(repository, record, "paid");
}

async function reconcile(repository, record) {
  const write = nextWrite(record);

  if (record.activeWrite && write) {
    const balance = await currentBalance(repository, write.plan, write.step);

    if (balance === write.step.after) {
      confirmStep(repository, record, write);
    } else if (balance === write.step.before) delete record.activeWrite;
    else return false;
  }
  await persist(
    repository,
    record,
    (await validateBatch(repository, record)) ? "verified" : "review",
  );
}

export async function finishShared(repository, expected, mode) {
  let finalStatus;

  await repository.withIssuanceLock("shared:" + expected.id, async () => {
    const record = await repository.readShared(expected.id);

    if (!record?.plans || record.revision !== expected.revision) return;

    const ids = record.plans.map((plan) => plan.actorId).sort();

    await lockedActors(repository, ids, async () => {
      if (mode === "check" && ["review", SharedStatus.SETTLING].includes(record.status))
        if ((await reconcile(repository, record)) === false) return;
      if (
        (mode === "resume" && record.status === "verified") ||
        (mode === "start" && record.status === SharedStatus.SETTLING)
      )
        await settle(repository, record);
      if (record.revision !== expected.revision) finalStatus = record.status;
    });
  });

  return finalStatus;
}
