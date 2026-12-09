// Temporary single-worker window for the December 6 integration runs (Amsterdam).
export const singleWorkerTonight =
  Date.now() >= Date.parse("2026-12-06T00:00:00+01:00") &&
  Date.now() < Date.parse("2026-12-07T06:00:00+01:00");
