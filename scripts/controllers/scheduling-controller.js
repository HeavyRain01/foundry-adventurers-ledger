function paneRequests(query, view) {
  let revision = 0;
  let writing;

  function begin(refresh = false) {
    // Journal hooks also fire during the command's own writes.
    if (refresh && writing?.()) return () => false;

    const ticket = ++revision;
    const owner = query.viewer();

    return () => ticket === revision && view.active() && !!owner && owner === query.viewer();
  }

  function startCommand() {
    writing = begin();

    return writing;
  }

  function finishCommand(active) {
    if (writing === active) writing = null;
  }

  return { begin, startCommand, finishCommand };
}

async function presentSchedule(query, view, active, focus, refresh) {
  if (!active()) return;
  try {
    const model = await query.load(view.selection());

    if (!active() || !model?.current()) return;

    const prepared = await view.prepare(model, refresh);

    if (prepared && active() && model.current()) view.present(prepared, focus, refresh);
  } catch (error) {
    if (active()) throw error;
  }
}

function runCommand(commands, view, requests, render) {
  return async (action, record) => {
    const active = requests.startCommand();

    try {
      if (!active()) return;

      const outcome = await commands[action](record);

      if (active()) view.notify(outcome);
    } catch (error) {
      if (active()) throw error;
    } finally {
      requests.finishCommand(active);
      if (active()) await render();
    }
  };
}

/** One controller per Schedules pane. Prepare offscreen before committing.
 * Editing invalidates pending reads. Only the active viewer can present a result.
 */
export function createSchedulingController(query, commands, view) {
  const requests = paneRequests(query, view);

  function render(focus, refresh = false) {
    return presentSchedule(query, view, requests.begin(refresh), focus, refresh);
  }

  async function edit(record) {
    const active = requests.begin();

    if (!active()) return;
    try {
      if (typeof record === "string") {
        const model = await query.load(record, false);

        if (!active() || !model?.current()) return;
        if (!model.record) return render();
        record = model.record;
      }

      await view.edit(record, active);
    } catch (error) {
      if (active()) throw error;
    }
  }

  return { render, edit, run: runCommand(commands, view, requests, render) };
}
