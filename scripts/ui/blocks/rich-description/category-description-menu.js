import { LOCALE_PREFIX } from "../../../core/identity.js";

const commands = [
  ["bold", "CategoryBold"],
  ["italic", "CategoryItalic"],
  ["underline", "CategoryUnderline"],
  ["strikethrough", "CategoryStrike"],
  ["bullet-list", "CategoryBullets"],
  ["number-list", "CategoryNumbers"],
  ["link", "CategoryLink"],
];

export function localizeDescriptionMenu(event) {
  const { ProseMirrorMenu, defaultSchema } = foundry.prosemirror;

  class LocalizedMenu extends ProseMirrorMenu {
    _getDropDownMenus() {
      const menus = super._getDropDownMenus();

      menus.format.title = "INVOICES.CategoryFormat";
      menus.table.title = "INVOICES.CategoryTable";

      return menus;
    }
  }
  event.plugins.menu = LocalizedMenu.build(defaultSchema);
}

export function configureCategoryMenu(event) {
  const { ProseMirrorMenu, defaultSchema } = foundry.prosemirror;
  const compact = event.target.closest(".invoices-transaction-details, .invoices-reminder-message");

  class CategoryMenu extends ProseMirrorMenu {
    _getDropDownMenus() {
      const { format, table } = super._getDropDownMenus();
      const marks = format.entries.find((item) => item.action === "inline").children;
      const actions = [...this.items, ...marks];
      const visible = compact
        ? commands.filter(([action]) => ["bold", "italic", "bullet-list", "link"].includes(action))
        : commands;
      const buttons = visible.map(([action, label]) => ({
        ...actions.find((item) => item.action === action),
        scope: "text",
        weight: 0,
        icon: foundry.utils.escapeHTML(game.i18n.localize(`${LOCALE_PREFIX}.${label}`)),
      }));

      this.items.splice(0, this.items.length, ...buttons);
      format.entries = format.entries.filter((item) => ["headings", "block"].includes(item.action));
      format.title = "INVOICES.CategoryFormat";
      table.title = "INVOICES.CategoryTable";

      return { format, table: { ...table, icon: undefined, weight: 0 } };
    }
  }
  event.plugins.menu = CategoryMenu.build(defaultSchema);
}
