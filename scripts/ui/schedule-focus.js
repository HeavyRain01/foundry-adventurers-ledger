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
