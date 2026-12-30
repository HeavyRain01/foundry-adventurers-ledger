import { SuggestionMenu } from "./suggestion-menu.js";
import { inputOptions, tokenAtSelection } from "./input-suggestion-options.js";

export function configureInputSuggestions(event) {
  const editor = event.target;
  const menu = editor.closest("label").nextElementSibling;

  event.plugins.inputSuggestions = new foundry.prosemirror.Plugin({
    view: (view) => new InputSuggestions(view, menu),
  });
}

class InputSuggestions extends SuggestionMenu {
  constructor(view, menu) {
    super(menu);
    this.view = view;
    view.dom.setAttribute("role", "textbox");
    view.dom.setAttribute("aria-multiline", "true");
    view.dom.setAttribute("aria-autocomplete", "list");

    const { signal } = this.controller;

    view.dom.addEventListener("keydown", (event) => this.keydown(event), { capture: true, signal });
    view.dom.addEventListener("blur", () => this.close(), { signal });

    const reposition = () => {
      if (this.menu.matches(":popover-open")) this.position();
    };

    window.addEventListener("scroll", reposition, { capture: true, signal });
    this.resize = new ResizeObserver(reposition);
    this.resize.observe(view.dom);
  }

  update() {
    const token = tokenAtSelection(this.view.state);

    if (!this.view.hasFocus() || !token || this.view.composing) return this.close();
    this.show(this.view.dom, inputOptions(this.view.dom, token.query), JSON.stringify(token));
  }

  position() {
    const caret = this.view.coordsAtPos(this.view.state.selection.from);
    const bounds = this.view.dom.getBoundingClientRect();

    this.menu.style.maxWidth = Math.max(1, Math.min(innerWidth, bounds.width)) + "px";

    const left = Math.max(
      0,
      bounds.left,
      Math.min(caret.left, Math.min(innerWidth, bounds.right) - this.menu.offsetWidth),
    );
    const top =
      caret.bottom + 4 + this.menu.offsetHeight <= innerHeight
        ? caret.bottom + 4
        : Math.max(0, caret.top - this.menu.offsetHeight - 4);

    this.menu.style.left = left + "px";
    this.menu.style.top = top + "px";
  }

  accept(name) {
    const token = tokenAtSelection(this.view.state);

    if (!token || !inputOptions(this.view.dom, token.query).some((option) => option.name === name))
      return this.close();

    const transaction = this.view.state.tr.insertText("{{" + name + "}}", token.from, token.to);

    // Foundry bundles prosemirror-history but does not export its closeHistory helper.
    transaction.setMeta("closeHistory$", true);
    this.view.dispatch(transaction.scrollIntoView());
    this.view.dispatch(this.view.state.tr.setMeta("closeHistory$", true));
    this.view.focus();
    this.close();
  }

  destroy() {
    super.destroy();
    this.resize.disconnect();
  }
}
