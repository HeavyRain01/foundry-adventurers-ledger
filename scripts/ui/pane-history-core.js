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
      remember(session);
      session.focus = null;
    }
    session.view = view;
  }
  return { sessions, keys: () => active, layout, assign, visit };
}

function remember(session) {
  if (!session.busy)
    session.trail.push({ key: session.key, view: session.view, focus: session.focus });
}
