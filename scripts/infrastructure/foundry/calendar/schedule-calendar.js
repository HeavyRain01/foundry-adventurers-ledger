// Legacy scheduling hosts read the live clock on demand. Only the lookup
// is bound at init so a world setting or a provider can change at any time.
let lookup;

export function bindScheduleCalendar(scheduleCalendar) {
  lookup = scheduleCalendar;
}

export function scheduleCalendar() {
  return lookup();
}
