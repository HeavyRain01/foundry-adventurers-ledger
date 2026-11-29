function matchesLayout(saved, current) {
  return (
    saved.columns === current.columns &&
    Boolean(saved.collapsed) === Boolean(current.collapsed) &&
    saved.panes.every((destination, index) => destination === current.panes[index]) &&
    saved.widths.every((width, index) => width === current.widths[index])
  );
}

function savedRows(element, state, update) {
  const section = element.querySelector("[data-workspace-saved-section]");
  const list = element.querySelector("[data-workspace-saved]");
  const template = section.querySelector("[data-workspace-saved-row]");
  return () => {
    section.hidden = !state.saved.length;
    list.replaceChildren();
    for (const { name, layout } of state.saved) {
      const row = template.content.cloneNode(true);
      const button = row.querySelector("button");
      button.value = name;
      button.querySelector("span").textContent = name;
      button.addEventListener("click", () => {
        state.selected = name;
        update(structuredClone(layout));
      });
      list.append(row);
    }
  };
}

export function bindLayouts(element, state, update) {
  const form = element.querySelector("[data-workspace-save]");
  const name = form.elements.namedItem("layoutName");
  const renderRows = savedRows(element, state, update);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const label = name.value.trim();
    if (!label) return;
    const record = { name: label, layout: structuredClone(state.layout) };
    const index = state.saved.findIndex((saved) => saved.name === label);
    if (index === -1) state.saved.push(record);
    else state.saved[index] = record;
    state.selected = label;
    renderRows();
    update(state.layout);
    name.value = "";
  });
  renderRows();
  return (layout) => {
    const active = state.saved.find((record) => record.name === state.selected);
    const matching = active
      ? matchesLayout(active.layout, layout) && active
      : state.saved.find((record) => matchesLayout(record.layout, layout));
    for (const button of element.querySelectorAll("[data-workspace-saved] button"))
      button.setAttribute("aria-current", String(button.value === matching?.name));
  };
}
