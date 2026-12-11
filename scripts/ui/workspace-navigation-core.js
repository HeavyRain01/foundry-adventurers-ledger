export const pageOf = (instance) => instance.split("~")[0];

export function pageInstances(page) {
  return [page, page + "~2", page + "~3"];
}

function localInstance(page, visible, index, eligible) {
  const source = visible[index];
  if (pageOf(source) === page && eligible(source)) return source;
  return pageInstances(page).find((key) => !visible.includes(key) && eligible(key));
}

export function cardLayout(state, actions) {
  return (source, page, editing) => {
    const visible = state.layout.panes.slice(0, state.layout.columns);
    const index = visible.indexOf(source);
    if (index < 0 || editing(source)) return null;
    const target = localInstance(page, visible, index, (key) => !editing(key));
    if (!target) return null;
    actions.assign(index, target);
    actions.focus(index);
    return target;
  };
}

function paneAssignments(state, update, replacing) {
  function swap(first, second, save = true) {
    const panes = [...state.layout.panes];
    [panes[first], panes[second]] = [panes[second], panes[first]];
    update({ ...state.layout, panes }, save);
  }
  function assign(index, instance, save = true) {
    const panes = [...state.layout.panes];
    if (panes[index] === instance) return;
    replacing(index, instance);
    const previous = panes.indexOf(instance);
    if (previous >= 0) return swap(index, previous, save);
    panes[index] = instance;
    update({ ...state.layout, panes }, save);
  }
  return { swap, assign };
}

export function paneActions(state, update, activePane, focusPane, replacing = () => {}) {
  const { swap, assign } = paneAssignments(state, update, replacing);
  function choose(index, page) {
    const visible = state.layout.panes.slice(0, state.layout.columns);
    const instance = localInstance(page, visible, index, () => true);
    assign(index, instance);
    focusPane(index);
  }
  function navigate(page, exact, eligible = () => true, source, save = true) {
    const visible = state.layout.panes.slice(0, state.layout.columns);
    const origin = source ? visible.indexOf(source) : activePane();
    if (origin < 0) return;
    const instance = exact ?? localInstance(page, visible, origin, eligible);
    if (!instance) return;
    const index = visible.indexOf(instance);
    if (index < 0) assign(origin, instance, save);
    focusPane(index < 0 ? origin : index);
    return instance;
  }
  return {
    assign,
    choose,
    navigate,
    focus: focusPane,
    next: (index) => swap(index, (index + 1) % state.layout.columns),
    swap,
  };
}
