import { MODULE_ID } from "../core/identity.js";

export const templates = Object.freeze({
  actions: `modules/${MODULE_ID}/templates/actions.hbs`,
  "batch-rows": `modules/${MODULE_ID}/templates/batch-rows.hbs`,
  "batch-tracking": `modules/${MODULE_ID}/templates/batch-tracking.hbs`,
  "catalog-edit-panel": `modules/${MODULE_ID}/templates/catalog-edit-panel.hbs`,
  "catalog-workspace": `modules/${MODULE_ID}/templates/catalog-workspace.hbs`,
  "catalog-detail": `modules/${MODULE_ID}/templates/catalog-detail.hbs`,
  "catalog-metadata": `modules/${MODULE_ID}/templates/catalog-metadata.hbs`,
  "catalog-editor": `modules/${MODULE_ID}/templates/catalog-editor.hbs`,
  "catalog-manager": `modules/${MODULE_ID}/templates/catalog-manager.hbs`,
  "catalog-preview": `modules/${MODULE_ID}/templates/catalog-preview.hbs`,
  "compose-panel": `modules/${MODULE_ID}/templates/compose-panel.hbs`,
  composer: `modules/${MODULE_ID}/templates/composer.hbs`,
  currencies: `modules/${MODULE_ID}/templates/currencies.hbs`,
  history: `modules/${MODULE_ID}/templates/history.hbs`,
  "history-rows": `modules/${MODULE_ID}/templates/history-rows.hbs`,
  "item-picker": `modules/${MODULE_ID}/templates/item-picker.hbs`,
  invoice: `modules/${MODULE_ID}/templates/invoice.hbs`,
  issuance: `modules/${MODULE_ID}/templates/issuance.hbs`,
  "issuance-list": `modules/${MODULE_ID}/templates/issuance-list.hbs`,
  "issuance-settings": `modules/${MODULE_ID}/templates/issuance-settings.hbs`,
  manager: `modules/${MODULE_ID}/templates/manager.hbs`,
  "pair-filters": `modules/${MODULE_ID}/templates/pair-filters.hbs`,
  reminder: `modules/${MODULE_ID}/templates/reminder.hbs`,
  "reminder-form": `modules/${MODULE_ID}/templates/reminder-form.hbs`,
  reservations: `modules/${MODULE_ID}/templates/reservations.hbs`,
  rewards: `modules/${MODULE_ID}/templates/rewards.hbs`,
  statistics: `modules/${MODULE_ID}/templates/statistics.hbs`,
});

export function renderTemplate(name, templateContext) {
  return foundry.applications.handlebars.renderTemplate(templates[name], templateContext);
}
