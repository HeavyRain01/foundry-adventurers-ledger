import { nextInstallment, occurrenceLabel } from "../invoices/schedule-core.js";
import { translate } from "./dialogs.js";

export function intervalLabel(calendar, days) {
  if (days === 1) return translate("Scheduledaily");
  if (days === calendar.weekLength) return translate("Scheduleweekly");
  return days % calendar.weekLength === 0
    ? translate("ScheduleWeeks", { count: days / calendar.weekLength })
    : translate("Scheduleinterval", { count: days });
}

export function preview(calendar, schedule, immediate) {
  const { rule, preset, due } = schedule;
  const title =
    preset === "once" ? translate("ScheduleOnceSummary") : translate("ScheduleUpcoming");
  const first = occurrenceLabel(calendar, due);
  const lines = [title, immediate ? translate("ScheduleNow") + " · " + first : first];
  if (preset !== "once") {
    let time = due;
    for (let index = 1; index < Math.min(schedule.installments ?? 3, 3); index++) {
      time = nextInstallment(calendar, schedule, time);
      lines.push(occurrenceLabel(calendar, time));
    }
    const name =
      rule.kind === "interval"
        ? intervalLabel(calendar, rule.days)
        : translate("Schedule" + (preset === "custom" ? "monthly" : preset));
    lines[0] +=
      " · " +
      (preset === "monthly"
        ? translate("MonthlyOnDay", { day: rule.anchor })
        : (rule.weekdays?.map((day) => calendar.weekdays[day]).join(", ") ?? name));
  }
  return lines.join("\n");
}

export function showFinal(editor, calendar, schedule) {
  const field = editor.querySelector("[data-final-invoice]");
  field.hidden = schedule.final == null;
  field.textContent = field.hidden
    ? ""
    : translate("FinalInvoice") + " · " + occurrenceLabel(calendar, schedule.final);
  return field.textContent;
}
