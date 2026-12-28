export function focusControl(body, focus) {
  if (focus === "roster") return body.querySelector("[data-schedule-recipients]")?.focus();
  if (focus)
    body
      .querySelector(
        '[data-schedule-filter="' +
          focus +
          '"],[data-history-term-target="' +
          focus +
          '"],[data-schedule-action="' +
          focus +
          '"],[data-schedule-open="' +
          focus +
          '"]',
      )
      ?.focus();
}

export function currentFocus(target) {
  const focused = document.activeElement;

  if (target.contains(focused)) {
    const { scheduleFilter, scheduleAction, scheduleOpen } = focused.dataset;

    return scheduleFilter || scheduleAction || scheduleOpen;
  }
}
