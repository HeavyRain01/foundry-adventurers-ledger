const ROW_HEIGHT = 34;

function mouseDrag(list) {
  let origin;
  let dragged = false;

  list.onpointerdown = (event) => {
    if (event.pointerType !== "mouse" || event.button !== 0) return;
    origin = { y: event.clientY, top: list.scrollTop };
    dragged = false;
  };
  list.onpointermove = (event) => {
    if (!origin || !(event.buttons & 1)) return;

    const delta = origin.y - event.clientY;

    if (!dragged && Math.abs(delta) < 4) return;
    dragged = true;
    list.setPointerCapture(event.pointerId);
    list.scrollTop = origin.top + delta;
  };
  list.onpointerup = list.onpointercancel = () => {
    origin = null;
  };

  return () => dragged;
}

export function wheelColumn(list, template, change) {
  let start,
    labels = [];
  const index = () =>
    Math.max(0, Math.min(labels.length - 1, Math.round(list.scrollTop / ROW_HEIGHT)));
  const read = () => start + index();
  const move = (position) => {
    list.scrollTop = (position - start) * ROW_HEIGHT;
    change(read());
  };

  bindInput(list, read, move);
  list.onscroll = () => change(read());

  return {
    read,
    paint: (model) => {
      if (
        start !== model.start ||
        labels.length !== model.labels.length ||
        labels.some((label, index) => label !== model.labels[index])
      ) {
        start = model.start;
        labels = model.labels;
        renderRows(list, template, start, labels);
      }
      if (read() !== model.value) list.scrollTop = (model.value - start) * ROW_HEIGHT;
      markPosition(list, model, labels[model.value - start]);
    },
  };
}

function renderRows(list, template, start, labels) {
  list.replaceChildren(
    ...labels.map((label, index) => {
      const row = template.content.firstElementChild.cloneNode(true);

      row.dataset.value = start + index;
      row.textContent = label;

      return row;
    }),
  );
}

function markPosition(list, model, label) {
  list.querySelector(".is-selected")?.classList.remove("is-selected");
  list.children[model.value - model.start]?.classList.add("is-selected");
  list.setAttribute("aria-valuenow", model.value);
  list.setAttribute("aria-valuetext", label);
  if (list.dataset.wheel === "year") return;
  list.setAttribute("aria-valuemin", model.start);
  list.setAttribute("aria-valuemax", model.start + model.labels.length - 1);
}

function bindInput(list, read, move) {
  const dragged = mouseDrag(list);

  bindWheelSteps(list, (step) => move(read() + step));
  list.onclick = (event) => {
    if (!dragged() && event.target.dataset.value !== undefined)
      move(Number(event.target.dataset.value));
  };
  list.onkeydown = (event) => {
    const delta = { ArrowDown: 1, ArrowUp: -1 }[event.key];

    if (!delta) return;
    event.stopPropagation();
    event.preventDefault();
    move(read() + delta);
  };
}

function bindWheelSteps(list, stepBy) {
  let pixels = 0;
  let lastEvent = -Infinity;

  list.addEventListener(
    "wheel",
    (event) => {
      const delta = event.deltaY;

      if (event.ctrlKey || !delta || Math.abs(event.deltaX) > Math.abs(delta)) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.timeStamp - lastEvent > 180 || Math.sign(delta) !== Math.sign(pixels)) pixels = 0;
      lastEvent = event.timeStamp;
      pixels += delta;
      if (event.deltaMode === WheelEvent.DOM_DELTA_PIXEL && Math.abs(pixels) < ROW_HEIGHT) return;
      stepBy(Math.sign(delta));
      pixels = 0;
    },
    { passive: false },
  );
}
