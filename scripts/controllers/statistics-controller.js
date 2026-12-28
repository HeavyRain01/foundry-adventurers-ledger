/**
 * One controller per pane or dialog. Refresh replaces the data source. Filter
 * changes reuse it. Only the latest request may commit prepared output.
 * render(filters, refresh) resolves to true only after a successful presentation.
 * A superseded or inactive request resolves to false, including late failures.
 * @param {{load: Function}} service Loads a viewer-scoped query.
 * @param {{active: Function, prepare: Function, present: Function}} view
 *   Prepare offscreen. Only present may replace visible content.
 * @param {object} [initial] Preloaded query for the standalone dialog.
 */
export function createStatisticsController(service, view, initial) {
  let source = initial;
  let revision = 0;

  async function render(filters, refresh = false) {
    const request = ++revision;
    const active = () => request === revision && view.active();

    function valid(query) {
      if (!active()) return false;
      if (query.current()) return true;
      source = undefined;

      return false;
    }

    if (!active()) return false;
    if (refresh || !source) source = service.load();
    try {
      const query = await source;

      if (!valid(query)) return false;

      const model = query.report(filters);
      const content = await view.prepare(model);

      if (!valid(query)) return false;
      view.present(content, model.filters);

      return true;
    } catch (error) {
      if (!active()) return false;
      source = undefined;
      throw error;
    }
  }

  return { render };
}
