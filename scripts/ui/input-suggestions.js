import { listboxCommand } from "../input/native-controls.js";
import { LOCALE_PREFIX } from "../core/identity.js";
import { inputOptions, tokenAtSelection } from "./input-suggestion-options.js";

const typeLabels = {
  text: "CatalogText",
  number: "CatalogNumber",
  choice: "CatalogChoice",
  rollTable: "CatalogTable",
  inlineRoll: "InlineRoll",
};

export function configureInputSuggestions(event) {
  const editor = event.target;
  const menu = editor.closest("label").nextElementSibling;
  event.plugins.inputSuggestions = new foundry.prosemirror.Plugin({
    view: (view) => new InputSuggestions(view, menu),
  });
}

class InputSuggestions {
  constructor(view, menu) {
    this.view = view;
    view.dom.setAttribute("role", "textbox");
    view.dom.setAttribute("aria-multiline", "true");
    view.dom.setAttribute("aria-autocomplete", "list");
    this.menu = menu;
    this.list = menu.querySelector("[data-input-options]");
    this.list.id = foundry.utils.randomID();
    this.controller = new AbortController();
    const { signal } = this.controller;
    view.dom.addEventListener("keydown", (event) => this.keydown(event), { capture: true, signal });
    view.dom.addEventListener("blur", () => this.close(), { signal });
    menu.addEventListener("mousedown", (event) => event.preventDefault(), { signal });
    menu.addEventListener(
      "click",
      (event) => {
        const option = event.target.closest("[data-option]");
        if (option) this.accept(option.dataset.option);
      },
      { signal },
    );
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
    const key = JSON.stringify(token);
    if (key === this.dismissed) return;
    if (key !== this.key) this.active = -1;
    this.key = key;
    this.dismissed = null;
    this.options = inputOptions(this.view.dom, token.query);
    this.render();
    this.menu.showPopover();
    this.position();
  }

  render() {
    const template = this.menu.querySelector("[data-input-option]");
    this.list.replaceChildren(
      ...this.options.map(({ name, type }, index) => {
        const row = template.content.firstElementChild.cloneNode(true);
        row.dataset.option = name;
        row.id = this.list.id + "-" + index;
        row.querySelector("[data-option-name]").textContent = name;
        row.querySelector("[data-option-type]").textContent = game.i18n.localize(
          LOCALE_PREFIX + "." + typeLabels[type],
        );
        return row;
      }),
    );
    const empty = !this.options.length;
    this.menu.querySelector("[data-input-help]").hidden = empty;
    this.menu.querySelector("[data-input-empty]").hidden = !empty;
    this.menu.querySelector("[data-input-recovery]").hidden = !empty;
    this.view.dom.setAttribute("aria-controls", this.list.id);
    this.select(this.active);
  }

  select(index) {
    this.active = index;
    const row = this.list.children[index];
    for (const option of this.list.children)
      option.setAttribute("aria-selected", String(option === row));
    if (row) {
      this.view.dom.setAttribute("aria-activedescendant", row.id);
      row.scrollIntoView({ block: "nearest" });
    } else this.view.dom.removeAttribute("aria-activedescendant");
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

  keydown(event) {
    if (
      !this.menu.matches(":popover-open") ||
      event.isComposing ||
      event.ctrlKey ||
      event.altKey ||
      event.metaKey ||
      event.shiftKey
    )
      return;
    const command = listboxCommand(event);
    if (!command || (command !== "close" && !this.options.length)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (command === "close") {
      this.close();
      this.dismissed = JSON.stringify(tokenAtSelection(this.view.state));
    } else if (command === "accept") this.accept(this.options[Math.max(0, this.active)].name);
    else if (command === "next") this.select((this.active + 1) % this.options.length);
    else this.select(this.active <= 0 ? this.options.length - 1 : this.active - 1);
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

  close() {
    if (this.menu.matches(":popover-open")) this.menu.hidePopover();
    this.view.dom.removeAttribute("aria-controls");
    this.view.dom.removeAttribute("aria-activedescendant");
    this.key = this.dismissed = null;
  }

  destroy() {
    this.close();
    this.controller.abort();
    this.resize.disconnect();
  }
}
