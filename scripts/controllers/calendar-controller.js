/**
 * Open a single range draft. The host owns focus and its current selection.
 * Validation is synchronous. Only Apply commits a valid range.
 */
export async function editCalendarRange(view, resolveRange) {
  if (!view.begin()) return;

  try {
    await view.prepare();
    if (!view.active()) return view.release();
    view.show(rangeActions(view, resolveRange));
  } catch (error) {
    view.release();
    throw error;
  }
}

function rangeActions(view, resolveRange) {
  let closed = false;

  function finish(range) {
    if (closed) return;
    closed = true;
    if (!view.active()) return view.release();
    if (range) view.commit(range);

    return view.close();
  }

  return {
    cancel: () => finish(),
    apply(from, through) {
      if (closed) return;
      if (!view.active()) return finish();

      const { range, problem } = resolveRange(from, through);

      return problem ? view.invalid(problem) : finish(range);
    },
  };
}
