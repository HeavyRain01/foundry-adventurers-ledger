import { SharedAction } from "../../domains/transactions/shared/shared-options-core.js";
import { bindSchedule } from "../scheduling/schedule-editor.js";
import { fillTiming } from "../scheduling/schedule-timing-edit.js";
import { resolveSchedule } from "../../domains/scheduling/schedule-core.js";
import { suggestedAmount } from "../../domains/transactions/shared/terms/shared-quote-core.js";
import { sharedContext, sharedText } from "./shared-context.js";
import { dialog } from "../blocks/dialog/dialogs.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";
import { reviewIdentity } from "../compose/transaction-review.js";

function question(template, context, label, render, answer) {
  const closed = Promise.withResolvers();
  let submitted = null;
  const buttons = [
    { action: "back", label: translate("PaneBack"), callback: (event, button, app) => app.close() },
    {
      action: "continue",
      label,
      callback: async (event, button, app) => {
        if (submitted) return;

        const fields = answer(app.element);

        if (!fields)
          return ui.notifications.warn(
            sharedText(template === "shared-time" ? "OnceOnly" : "Invalid"),
          );
        submitted = fields;
        await app.close();
      },
    },
  ];

  return dialog(template, sharedText("Title"), context, buttons, {
    ...reviewIdentity(),
    position: { width: template === "shared-time" ? 828 : 460 },
    form: { closeOnSubmit: false },
    render,
    close: () => closed.resolve(submitted),
  }).then(() => closed.promise);
}

async function editTime(record, scheduleCalendar) {
  const calendar = scheduleCalendar();

  if (!calendar || record.timer.key !== calendar.key) return unavailable();

  const context = sharedContext(record, game.user, { scheduleCalendar });
  let read;
  const first = await question(
    "shared-time",
    context,
    translate("Review"),
    async (event, app) => {
      read = await bindSchedule(app.element, scheduleCalendar);
      fillTiming(app.element, record.timer, calendar);
    },
    () => validDraft(read?.()),
  );

  if (!first) return null;

  const timer = resolveSchedule(scheduleCalendar(), first.draft);

  if (timer.error) {
    ui.notifications.warn(translate(timer.error));

    return null;
  }

  return question(
    "shared-message",
    { ...context, prompt: sharedText("ChangeTime", { date: first.label }) },
    translate("Shared.SaveTime"),
    null,
    () => ({ timer }),
  );
}

function allocation(root) {
  const allocations = [...root.querySelectorAll("[data-proposal-actor]")].map((row) => ({
    actorId: row.dataset.proposalActor,
    amounts: [...row.querySelectorAll("input")].map((field) => field.valueAsNumber),
  }));

  return { allocations };
}

function review(record, type, button, scheduleCalendar) {
  const context = sharedContext(record, game.user, { scheduleCalendar });
  const fields = {
    ...context,
    split: type === "propose",
    percent: type === "percentage",
    prompt: sharedText("Prompt." + type),
  };

  addWriteDetails(record, fields);
  if (type === "resume")
    fields.recovery = context.transfers.map((row) => row.name + " · " + row.amount).join(", ");

  return question("shared-message", fields, button.textContent.trim(), null, (root) => {
    if (fields.split) return allocation(root);
    if (fields.percent) return { percent: root.querySelector("[data-shared-percent]").value };

    return {};
  });
}

async function adjust(record, actorId, type, button) {
  const input = button.closest(".invoices-shared-window__line").querySelector("input");

  if (type === "plus") input.stepUp();
  else if (type === "minus") input.stepDown();
  else {
    const response = type === "percentage" ? await review(record, type, button) : {};

    if (!response) return;

    const amount = suggestedAmount(
      record,
      actorId,
      Number(input.dataset.shareAmount),
      type,
      response.percent,
    );

    if (amount === null) return;
    input.value = String(amount);
  }
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.focus();
}

function addWriteDetails(record, fields) {
  const write = record.activeWrite;

  if (write) {
    const step = record.plans.find((plan) => plan.actorId === write.actorId).steps[write.index];

    fields.recovery = sharedText("Expected", {
      actor: game.actors.get(write.actorId)?.name,
      before: step.before,
      after: step.after,
    });
  }
}

function unavailable() {
  ui.notifications.warn(translate("ScheduleUnavailable"));

  return null;
}

const reviewActions = [
  SharedAction.FINALIZE,
  "cancel",
  "cancelQuote",
  "issueNow",
  "propose",
  "check",
  "resume",
];

function resetTarget({ resetIndex, resetCopy }) {
  return { index: Number(resetIndex), ...(resetCopy && { copy: Number(resetCopy) }) };
}

export async function sharedAction(record, button, scheduleCalendar) {
  let type = button.dataset.sharedAction;

  if (type === SharedAction.SET_AUTO_BALANCE)
    return { type, fields: { enabled: !record.autoBalance } };
  if (type === SharedAction.RESET_LOOT) return { type, fields: resetTarget(button.dataset) };

  const row = button.closest("[data-share-owner]");
  const actorId = row?.dataset.shareOwner;

  if (["percentage", "equal", "remainder", "plus", "minus"].includes(type)) {
    await adjust(record, actorId, type, button);

    return null;
  }

  let fields = { actorId };

  if (type === "offer")
    fields.amounts = Array.from(row.querySelectorAll("input"), (field) => field.valueAsNumber);
  if (button.closest("[data-contest]"))
    fields.index = Number(button.closest("[data-contest]").dataset.contest);
  if (type === "withdrawClaim") {
    const amounts = [...record.shares.find((share) => share.actorId === actorId).amounts];

    amounts[fields.index] = 0;

    return { type: "offer", fields: { actorId, amounts } };
  }
  if (type === "editTime") {
    fields = await editTime(record, scheduleCalendar);
    type = "reschedule";
  }
  if (reviewActions.includes(type)) fields = await review(record, type, button, scheduleCalendar);

  return fields && { type, fields };
}

function validDraft(schedule) {
  return schedule?.draft && schedule;
}
