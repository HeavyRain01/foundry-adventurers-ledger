import { pageOf } from "./workspace-navigation-core.js";

export function paneSessions() {
  const sessions = new Map();
  let active = [];

  function layout(keys, initial) {
    active = keys;
    for (const key of sessions.keys()) if (!keys.includes(key)) sessions.delete(key);
    for (const key of keys)
      if (!sessions.has(key)) sessions.set(key, { key, view: initial(key), trail: [] });
  }

  function assign(index, key) {
    const session = sessions.get(active[index]);

    if (!session || session.key === key) return;
    remember(session);
    sessions.delete(session.key);
    Object.assign(session, { key, view: null, focus: null });
    sessions.set(key, session);
  }

  function visit(key, view) {
    const session = sessions.get(key);

    if (!session) return;
    if (session.view && session.view.id !== view.id) {
      if (!returnToCatalogParent(session, key, view)) remember(session);
      session.focus = null;
    }
    session.view = view;
  }

  return { sessions, keys: () => active, layout, assign, visit };
}

function returnToCatalogParent(session, key, view) {
  if (session.busy || view.id?.startsWith("editor:")) return false;

  const serviceEditor = pageOf(key) === "catalog" && session.view.id?.startsWith("editor:service:");

  if (pageOf(key) !== "places" && !serviceEditor) return false;

  const previous = session.trail.findLastIndex(
    (item) => item.key === key && item.view?.id === view.id,
  );

  if (previous < 0 || session.trail.slice(previous).some((item) => item.key !== key)) return false;
  session.trail.splice(previous);

  return true;
}

function remember(session) {
  if (!session.busy)
    session.trail.push({ key: session.key, view: session.view, focus: session.focus });
}
