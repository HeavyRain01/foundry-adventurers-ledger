function matchingControl(panel, button) {
  const attributes = Array.from(button.attributes).filter((attr) => attr.name.startsWith("data-"));

  if (!attributes.length) return;

  const selector = attributes.map((attr) => `[${attr.name}="${CSS.escape(attr.value)}"]`).join("");
  const index = Array.from(panel.querySelectorAll(selector)).indexOf(button);

  return (target) => target.querySelectorAll(selector)[index];
}

export function rememberPaneControl(stage, sessionFor) {
  stage.addEventListener(
    "click",
    (event) => {
      const panel = event.target.closest("[data-manager-panel]");
      const button = event.target.closest("button, [role=button]");

      if (!panel || !button || !button.closest("[data-manager-content]")) return;

      const session = sessionFor(panel);

      if (!session) return;

      const find = matchingControl(panel, button);
      const top = panel.scrollTop;
      const scroller = button.closest("[data-installments]");
      const scroll = scroller?.scrollTop;

      session.focus = (target) => {
        const control = find?.(target);
        const details = control?.closest("details");

        if (details) details.open = true;
        control?.focus({ preventScroll: true });
        target.scrollTop = top;

        const list = control?.closest("[data-installments]");

        if (list && scroll != null) list.scrollTop = scroll;
      };
    },
    true,
  );
}
