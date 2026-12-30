import { MODULE_ID } from "../core/identity.js";
import {
  active as activeMigrationGM,
  migrateJournals,
  needsMigration,
  planMigration,
} from "../infrastructure/persistence/journals/migration.js";
import { renderTemplate } from "../ui/templates/registry.js";
import { translate as local } from "../infrastructure/foundry/client-messages.js";

async function prompt(plans) {
  const labels = {
    catalogEntry: "MigrationCatalog",
    invoice: "MigrationTransactions",
    invoiceSeries: "Schedules",
    invoiceBatch: "JournalFolderBatches",
    pendingRoll: "MigrationRolls",
  };
  const counts = Object.groupBy(plans, (plan) => plan.type);
  const items = Object.keys(labels)
    .filter((type) => counts[type])
    .map((type) => ({ label: local(labels[type]), count: counts[type].length }));
  const content = plans.length
    ? await renderTemplate("migration", { message: local("MigrationWarning"), items })
    : local("MigrationRecovery");

  return foundry.applications.api.DialogV2.confirm({
    window: { title: local("MigrationTitle") },
    content,
    yes: { label: local(plans.length ? "MigrationStart" : "MigrationRetry") },
    no: { label: local("MigrationLater") },
    defaultYes: false,
    rejectClose: false,
  });
}

export async function offerMigration(vault) {
  if (!activeMigrationGM() || !needsMigration()) return;

  let retry = false;

  while (activeMigrationGM() && (retry || needsMigration())) {
    try {
      if (retry && !(await prompt([]))) return;

      const plans = await planMigration(vault);

      if (!plans.length || !(await prompt(plans))) return;

      const progress = ui.notifications.info(local("MigrationProgress"), { progress: true });

      try {
        await migrateJournals(vault, (pct) => progress.update({ pct }));
        if (!activeMigrationGM()) return;
        progress.update({ pct: 1 });
      } finally {
        if (progress.pct !== 1) progress.remove();
      }
      ui.notifications.info(local("MigrationComplete"));

      return;
    } catch (error) {
      console.error(MODULE_ID, error);
      retry = true;
    }
  }
}
