import { prepareGroup } from "../invoices/issuance-service.js";
import { revisedSchedule } from "../invoices/schedule-revisions-core.js";
import { occurrenceLabel, resolveSchedule } from "../invoices/schedule-core.js";
import { scheduleNotices, sendScheduleNotices } from "./schedule-notices.js";

function stamp(record) {
  return JSON.stringify([
    record.revision ?? 0,
    record.timer?.due,
    record.cancelled,
    record.issuedCount,
  ]);
}

export function scheduleManagement(records, repository, invoices, drive, calendar) {
  const locked = (record, work) => withSchedule(records, repository, record, work);

  async function sync(record) {
    const calendarReady = await calendar.sync(record);

    await sendScheduleNotices(records, await records.get("series", record.id));

    return calendarReady === false ? { warning: "ScheduleCalendarPending" } : {};
  }

  async function persist(record, changes) {
    if (record.cancelled || record.timer?.due === null) return { error: "ScheduleChanged" };

    const next = revisedSchedule(record, changes, repository.currentUserId(), Date.now());

    if (!next) return {};
    next.notices = scheduleNotices(record, next);
    await records.reseal("series", next);
    try {
      return await sync(next);
    } catch (error) {
      console.error(error);

      return { warning: "ScheduleNoticePending" };
    }
  }

  const save = saveDraft.bind(null, invoices, persist, repository.scheduleCalendar);

  return {
    list: () => records.list("series"),
    cancel: (record) => locked(record, (current) => persist(current, { cancelled: true })),
    issue: (record) => locked(record, (current) => drive(current, true)),
    retry: (record) => locked(record, sync),
    save: (record, ...fields) => locked(record, (current) => save(current, ...fields)),
  };
}

function updatedTimer(current, timing, scheduleCalendar) {
  if (timing?.preserve) return current.timer;
  if (!current.timer)
    return Number.isSafeInteger(timing?.manualDays) &&
      timing.manualDays >= 1 &&
      timing.manualDays <= 3650
      ? undefined
      : { error: "ScheduleChanged" };

  const mode = current.timer.preset === "once" ? "once" : "repeat";

  if (timing?.mode !== mode || timing.manualDays) return { error: "ScheduleChanged" };

  const calendar = scheduleCalendar();
  const timer = resolveSchedule(calendar, timing);

  if (!timer.error) timer.label = occurrenceLabel(calendar, timer.due);

  return timer;
}

async function withSchedule(records, repository, expected, work) {
  if (!repository.isAuthority()) return { error: "IssuanceAuthority" };

  let outcome = { error: "IssuanceAuthority" };

  await repository.withIssuanceLock("series:" + expected.id, async () => {
    const fresh = await records.get("series", expected.id);

    if (!repository.isAuthority() || !fresh || stamp(fresh) !== stamp(expected))
      outcome = { error: "ScheduleChanged" };
    else outcome = await work(fresh);
  });

  return outcome;
}

async function saveDraft(
  invoices,
  persist,
  scheduleCalendar,
  current,
  details,
  pairs,
  snapshot,
  timing,
  source,
) {
  if (Boolean(current.quote.catalog) !== Boolean(snapshot.catalog))
    return { error: "ScheduleChanged" };

  const timer = updatedTimer(current, timing, scheduleCalendar);

  if (timer?.error) return timer;

  const group = await prepareGroup(invoices, details, pairs, snapshot);

  if (group.error) return group;

  return persist(current, {
    ...group,
    name: snapshot.title || current.name,
    timer,
    source,
    ...(!current.timer && !timing?.preserve && { days: timing.manualDays }),
  });
}
