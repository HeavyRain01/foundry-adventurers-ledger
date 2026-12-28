import { revisedSchedule } from "./schedule-revisions-core.js";
import { scheduledTimer, updatedTimer } from "./schedule-timing-core.js";
import { scheduleNotices } from "./schedule-notices-core.js";

const CHANGED = Object.freeze({ error: "ScheduleChanged" });
const UNAUTHORIZED = Object.freeze({ error: "IssuanceAuthority" });

function stamp(record) {
  return JSON.stringify([
    record.revision ?? 0,
    record.timer?.due,
    record.cancelled,
    record.issuedCount,
  ]);
}

async function withSchedule(repository, expected, work) {
  if (!repository.isAuthority()) return UNAUTHORIZED;

  let outcome = UNAUTHORIZED;

  await repository.locked(expected.id, async () => {
    const fresh = await repository.get(expected.id);

    if (!repository.isAuthority() || !fresh || stamp(fresh) !== stamp(expected)) outcome = CHANGED;
    else outcome = await work(fresh);
  });

  return outcome;
}

async function sync({ repository, notes, notices }, record) {
  if (!repository.isAuthority()) return UNAUTHORIZED;

  const ready = await notes.sync(record);
  const current = await repository.get(record.id);
  const pending = [...(current.notices ?? [])];

  while (pending.length) {
    if (!repository.isAuthority()) return UNAUTHORIZED;
    await notices.send(pending[0]);
    if (!repository.isAuthority()) return UNAUTHORIZED;
    pending.shift();
    await repository.save({ ...current, notices: [...pending] });
  }

  return ready === false ? { warning: "ScheduleCalendarPending" } : {};
}

async function persist(dependencies, record, changes) {
  const { repository, notices, now, logError } = dependencies;

  if (!repository.isAuthority()) return UNAUTHORIZED;
  if (record.cancelled || record.timer?.due === null) return CHANGED;

  const next = revisedSchedule(record, changes, repository.currentUserId(), now());

  if (!next) return {};

  const changesToReport = next.cancelled ? [] : notices.changedFields(record, next);
  const added = scheduleNotices(record, next, changesToReport);

  next.notices = [
    ...(record.notices ?? []),
    ...added.map((notice) => ({ id: notices.newId(), ...notice })),
  ];
  await repository.save(next);
  try {
    return await sync(dependencies, next);
  } catch (error) {
    logError(error);

    return { warning: "ScheduleNoticePending" };
  }
}

async function saveDraft(dependencies, current, details, pairs, snapshot, timing, source) {
  if (Boolean(current.quote.catalog) !== Boolean(snapshot.catalog)) return CHANGED;

  const clock = current.timer && !timing?.preserve ? dependencies.scheduleCalendar() : null;
  const timer = updatedTimer(current, timing, clock);

  if (timer?.error) return timer;

  const group = await dependencies.prepare(details, pairs, snapshot);

  if (group.error) return group;
  if (clock && clock.key !== dependencies.scheduleCalendar()?.key)
    return { error: "ScheduleUnavailable" };

  return persist(dependencies, current, {
    ...group,
    name: snapshot.title || current.name,
    timer,
    source,
    ...(!current.timer && !timing?.preserve && { days: timing.manualDays }),
  });
}

async function queueSchedule(dependencies, details, pairs, snapshot, draft, source) {
  const { repository, prepare, scheduleCalendar, issuance, notes, now, requestScan } = dependencies;

  if (!repository.isAuthority()) return UNAUTHORIZED;

  const prepared = await prepare(details, pairs, snapshot);

  if (prepared.error) return prepared;
  if (!repository.isAuthority()) return UNAUTHORIZED;

  const timer = scheduledTimer(scheduleCalendar(), draft);

  if (timer.error) return timer;

  const name = snapshot.title || snapshot.catalog?.service?.name || snapshot.actorName;
  const record = await issuance.createSeries({ ...prepared, name, timer, source }, now());
  let ready = true;

  await repository.locked(record.id, async () => {
    const saved = await repository.get(record.id);

    ready = repository.isAuthority() && (await notes.sync(saved));
  });
  requestScan();

  return { seriesId: record.id, warning: ready === false ? "ScheduleCalendarPending" : null };
}

/** Schedule commands take the displayed record as an optimistic concurrency check.
 * Queue prepares recipients before resolving live time. Save and cancel commit
 * a revision before synchronization so retry never reapplies the edit.
 */
export function createScheduleService(dependencies) {
  const { repository, issueNow } = dependencies;
  const locked = (record, work) => withSchedule(repository, record, work);

  return {
    queue: (...args) => queueSchedule(dependencies, ...args),
    cancel: (record) =>
      locked(record, (current) => persist(dependencies, current, { cancelled: true })),
    issue: (record) => locked(record, issueNow),
    retry: (record) => locked(record, (current) => sync(dependencies, current)),
    save: (record, ...fields) =>
      locked(record, (current) => saveDraft(dependencies, current, ...fields)),
  };
}
