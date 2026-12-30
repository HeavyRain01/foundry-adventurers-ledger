import {
  categoryImages,
  restoreCategoryArtwork,
} from "../../domains/transactions/invoices/category-artwork.js";
import { INVOICE_VERSION } from "../../domains/transactions/invoices/invoice-core.js";
import { isAuthority } from "./invoice-repository.js";
import { listInvoices } from "../../infrastructure/persistence/foundry-invoices.js";
import { reportError } from "../../infrastructure/foundry/client-messages.js";

export async function restoreLegacyIcons({ repository, catalog, service }) {
  if (!isAuthority()) return;

  const images = categoryImages(catalog.historyEntries());
  const restore = (snapshot) =>
    snapshot.version < INVOICE_VERSION ? restoreCategoryArtwork(snapshot, images) : snapshot;

  await service.runExclusive(async () => {
    for (const invoice of await listInvoices(repository.read)) {
      if (restore(invoice.snapshot) === invoice.snapshot) continue;
      await repository
        .withActorLock(invoice.snapshot.actorId, async () => {
          const doc = await repository.freshDocument(invoice.id);
          const latest = await repository.read(doc);

          if (!latest || !isAuthority()) return;

          const snapshot = restore(latest.snapshot);

          if (snapshot !== latest.snapshot) await repository.outcome(doc, { ...latest, snapshot });
        })
        .catch(reportError);
    }
  });
}
