import { groupQuotes } from "../../domains/transactions/issuance/issuance-core.js";
import { SCHEDULE_MODE } from "../../domains/scheduling/schedule-options-core.js";

export const STATUS = Object.freeze({
  ACTIVE: "active",
  CANCELLED: "cancelled",
  COMPLETED: "completed",
});

export const ALL = "all";

export const RECURRING = "recurring";

export function scheduleRows(records, state) {
  const schedules = records.filter(
    (record) =>
      !(
        record.timer?.preset === SCHEDULE_MODE.ONCE &&
        record.timer.due === null &&
        !record.cancelled
      ),
  );
  const rosters = schedules.map(groupQuotes);
  const visible = schedules.filter((record, index) => {
    const type = record.timer?.preset === SCHEDULE_MODE.ONCE ? SCHEDULE_MODE.ONCE : RECURRING;
    const status = record.cancelled
      ? STATUS.CANCELLED
      : record.completed || record.timer?.due === null
        ? STATUS.COMPLETED
        : STATUS.ACTIVE;

    return (
      (state.status === ALL || state.status === status) &&
      (state.type === ALL || state.type === type) &&
      (!state.actorId || rosters[index].some((pair) => pair.actorId === state.actorId))
    );
  });

  return { visible, rosters, hasSchedules: schedules.length > 0 };
}
