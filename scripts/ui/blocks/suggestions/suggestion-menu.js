import { listboxCommand } from "../../../input/native-controls.js";
import { LOCALE_PREFIX } from "../../../core/identity.js";

const typeLabels = {
  text: "CatalogText",
  number: "CatalogNumber",
  choice: "CatalogChoice",
  item: "CatalogItem",
  rollTable: "CatalogTable",
  inlineRoll: "InlineRoll",
};

export class SuggestionMenu {
  constructor(menu) {
    this.menu = menu;
    this.list = menu.querySelector("[data-input-options]");
    this.list.id = foundry.utils.randomID();
    this.controller = new AbortController();

    const { signal } = this.controller;

    menu.addEventListener("mousedown", (event) => event.preventDefault(), { signal });
    menu.addEventListener(
      "click",
      (event) => {
        const option = event.target.closest("[data-option]");

        if (option) this.accept(option.dataset.option);
      },
      { signal },
    );
  }

  show(dom, options, key) {
    this.dom = dom;
    if (key === this.dismissed) return;
    if (key !== this.key) this.active = -1;
    this.key = key;
    this.dismissed = null;
    this.options = options;
    this.render();
    this.menu.showPopover();
    this.position();
  }

  render() {
    const template = this.menu.querySelector("[data-input-option]");

    this.list.replaceChildren(
      ...this.options.map(({ name, type, preview }, index) => {
        const row = template.content.firstElementChild.cloneNode(true);

        row.dataset.option = name;
        row.id = this.list.id + "-" + index;
        row.querySelector("[data-option-name]").textContent = name;
        row.querySelector("[data-option-type]").textContent =
          preview ?? game.i18n.localize(LOCALE_PREFIX + "." + typeLabels[type]);

        return row;
      }),
    );

    const empty = !this.options.length;

    this.menu.querySelector("[data-input-help]").hidden = empty;
    this.menu.querySelector("[data-input-empty]").hidden = !empty;
    this.menu.querySelector("[data-input-recovery]").hidden = !empty;
    this.dom?.setAttribute("aria-controls", this.list.id);
    this.select(this.active);
  }

  select(index) {
    this.active = index;

    const row = this.list.children[index];

    for (const option of this.list.children)
      option.setAttribute("aria-selected", String(option === row));
    if (row) {
      this.dom?.setAttribute("aria-activedescendant", row.id);
      row.scrollIntoView({ block: "nearest" });
    } else this.dom?.removeAttribute("aria-activedescendant");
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
      const key = this.key;

      this.close();
      this.dismissed = key;
    } else if (command === "accept") this.accept(this.options[Math.max(0, this.active)].name);
    else if (command === "next") this.select((this.active + 1) % this.options.length);
    else this.select(this.active <= 0 ? this.options.length - 1 : this.active - 1);
  }

  close() {
    if (this.menu.matches(":popover-open")) this.menu.hidePopover();
    this.dom?.removeAttribute("aria-controls");
    this.dom?.removeAttribute("aria-activedescendant");
    this.key = this.dismissed = null;
  }

  destroy() {
    this.close();
    this.controller.abort();
  }
}
