// Track step identities per draft. Their numbers can change when terms or inputs change.
export function progressFor(previous, route, active, errors) {
  const reached = new Set();
  const required = new Set();
  const attention = new Set();
  const last = route.findLastIndex((step) => previous?.reached.has(step));
  const index = route.indexOf(active);

  for (const [position, step] of route.entries()) {
    if (position > Math.max(index, last)) break;
    reached.add(step);
    if (
      step !== active &&
      position <= last &&
      (previous.required.has(step) || !previous.route.includes(step))
    )
      required.add(step);

    const revisiting = position !== index || position < last || previous?.attention.has(step);

    if (required.has(step) || (revisiting && errors.has(step))) attention.add(step);
  }

  return { route, reached, required, attention };
}

export function destination(progress, errors, active, target) {
  const { route, reached, required } = progress;

  if (!reached.has(target)) return active;
  if (route.indexOf(target) <= route.indexOf(active)) return target;

  return route.find((step) => step === target || required.has(step) || errors.has(step));
}
