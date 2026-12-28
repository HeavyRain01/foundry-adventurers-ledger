import { readyToIssue, planOccurrence, advancedSchedule } from "./occurrences-core.js";
import { occurrenceLabel } from "./schedule-core.js";

/** The active GM scans under a series lock. Manual commands arrive under that
 * same lock. Transactions own pinned versions and idempotent recipient delivery.
 */
export function createOccurrenceService(dependencies) {
  const { repository, scheduleCalendar, notes, issuance, capture, reportError } = dependencies;
  const timed = (seriesId, early) => issueTimed(dependencies, seriesId, early);

  async function scan() {
    if (!repository.isAuthority()) return;

    const calendar = scheduleCalendar();

    if (!calendar) return;
    for (const record of await repository.list()) {
      if (!repository.isAuthority()) return;
      if (!readyToIssue(record, calendar)) continue;
      await repository.locked(record.id, () => timed(record.id)).catch(reportError);
    }
  }

  async function issueNow(record) {
    if (!repository.isAuthority()) return { error: "IssuanceAuthority" };
    if (record.cancelled || record.timer?.due === null) return { error: "ScheduleChanged" };
    if (record.timer) return timed(record.id, true);

    const delivery = record.trigger
      ? await notes.early(record)
      : await issuance.issueOccurrence(record.id, "manual:" + (record.issuedCount ?? 0));

    if (delivery?.error) return delivery;
    if (!repository.isAuthority()) return { error: "IssuanceAuthority" };
    await repository.save(advancedSchedule(record, capture()?.display));

    return {};
  }

  return { scan, issueNow };
}

async function issueTimed(
  { repository, scheduleCalendar, issuance, notes, warn },
  seriesId,
  early = false,
) {
  const record = await repository.get(seriesId);
  const calendar = scheduleCalendar();

  if (!repository.isAuthority() || !readyToIssue(record, calendar, early))
    return { error: "ScheduleUnavailable" };

  const plan = planOccurrence(calendar, record.timer);
  const issue = early ? issuance.issueEarly : issuance.issueOccurrence;
  const delivery = await issue(seriesId, plan.occurrence, plan.timing);

  if (delivery.error) {
    if (!early) warn(delivery.error);

    return delivery;
  }
  if (!repository.isAuthority()) return { error: "IssuanceAuthority" };

  const next = advancedSchedule(record, occurrenceLabel(calendar, calendar.now()), plan.timer);

  await repository.save(next);
  if (repository.isAuthority()) await notes.sync(next);

  return delivery;
}
