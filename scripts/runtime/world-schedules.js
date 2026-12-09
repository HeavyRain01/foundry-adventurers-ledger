import { scheduleCalendar } from "../invoices/schedule-calendar.js";
import { initialSchedule } from "../invoices/schedule-revisions-core.js";
import { nextInstallment, occurrenceLabel, resolveSchedule } from "../invoices/schedule-core.js";
import { prepareGroup } from "../invoices/issuance-service.js";
import { observe, reportError, translate } from "../ui/dialogs.js";

export function worldSchedules(records, repository, invoices, issuance, calendarNotes) {
  async function scan() {
    if (!repository.isAuthority()) return;
    const calendar = scheduleCalendar();
    if (!calendar) return;
    for (const { id: seriesId, timer, cancelled } of await records.list("series")) {
      if (
        cancelled ||
        timer?.key !== calendar.key ||
        !Number.isFinite(timer.due) ||
        timer.due > calendar.now()
      )
        continue;
      await repository
        .withIssuanceLock("series:" + seriesId, () =>
          issueDue(records, repository, issuance, seriesId, calendarNotes),
        )
        .catch(reportError);
    }
  }
  const dependencies = { records, repository, invoices, issuance, calendarNotes, scan };
  return {
    queue: (...args) => queueSchedule(dependencies, ...args),
    scan,
    drive: (...args) => issueOnDemand(dependencies, ...args),
  };
}

export function scheduleHooks(schedules) {
  const scan = () => {
    if (game.ready) observe(schedules.scan());
  };
  Hooks.on("updateWorldTime", scan);
  Hooks.on("userConnected", scan);
  Hooks.on("updateSetting", (setting) => {
    if (setting.key?.endsWith(".gameTimeProvider")) scan();
  });
}
async function issueDue(records, repository, issuance, seriesId, calendarNotes, early = false) {
  const record = await records.get("series", seriesId);
  const timer = record?.timer;
  const calendar = scheduleCalendar();
  if (
    record?.cancelled ||
    record?.calendarPending ||
    !repository.isAuthority() ||
    !calendar ||
    timer?.key !== calendar.key ||
    !Number.isFinite(timer.due) ||
    (!early && timer.due > calendar.now())
  )
    return { error: "ScheduleUnavailable" };
  return deliverTimed({
    record,
    calendar,
    timer,
    early,
    calendarNotes,
    issuance,
    records,
    seriesId,
  });
}
async function deliverTimed({
  record,
  calendar,
  timer,
  early,
  calendarNotes,
  issuance,
  records,
  seriesId,
}) {
  const due = nextInstallment(calendar, timer, Math.max(timer.due, calendar.now()));
  const label = due === null ? null : occurrenceLabel(calendar, due);
  const issue = early ? issuance.issueEarly : issuance.issueOccurrence;
  const delivery = await issue(seriesId, "world:" + timer.due, {
    occurrenceTime: timer.label,
    planned: label,
  });
  if (delivery.error) {
    if (!early) ui.notifications.warn(translate(delivery.error));
    return delivery;
  }
  const next = advancedRecord(record, timer, due, label, calendar);
  await records.reseal("series", next);
  await calendarNotes.sync(next);
  return delivery;
}

async function queueSchedule(
  { records, repository, invoices, calendarNotes, scan },
  details,
  pairs,
  snapshot,
  draft,
  source,
) {
  if (!repository.isAuthority()) return { error: "IssuanceAuthority" };
  const prepared = await prepareGroup(invoices, details, pairs, snapshot);
  if (prepared.error) return prepared;
  const calendar = scheduleCalendar();
  const timer = resolveSchedule(calendar, draft);
  if (timer.error) return timer;
  timer.label = occurrenceLabel(calendar, timer.due);
  const name = snapshot.title || snapshot.catalog?.service?.name || snapshot.actorName;
  const definition = { ...prepared, name, timer, source };
  const initial = initialSchedule(definition, repository.currentUserId(), Date.now());
  const record = await records.create("series", initial);
  let calendarReady = true;
  await repository.withIssuanceLock("series:" + record.id, async () => {
    calendarReady = await calendarNotes.sync(await records.get("series", record.id));
  });
  observe(scan());
  return {
    seriesId: record.id,
    warning: calendarReady === false ? "ScheduleCalendarPending" : null,
  };
}

async function issueOnDemand({ records, repository, issuance, calendarNotes }, record, early) {
  if (record.cancelled || record.timer?.due === null) return { error: "ScheduleChanged" };
  if (record.timer) return issueDue(records, repository, issuance, record.id, calendarNotes, early);
  const delivery = record.trigger
    ? await calendarNotes.early(record)
    : await issuance.issueOccurrence(record.id, "manual:" + (record.issuedCount ?? 0));
  if (delivery?.error) return delivery;
  await records.reseal("series", {
    ...record,
    issuedCount: (record.issuedCount ?? 0) + 1,
    lastIssued: repository.captureGameTime()?.display,
  });
  return {};
}

function advancedRecord(record, timer, due, label, calendar) {
  return {
    ...record,
    issuedCount: (record.issuedCount ?? 0) + 1,
    lastIssued: occurrenceLabel(calendar, calendar.now()),
    timer: { ...timer, due, label },
  };
}
