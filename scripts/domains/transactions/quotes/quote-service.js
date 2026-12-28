import { createSnapshot, parseDescription, priceLines } from "../invoices/invoice-core.js";
import { collectPrice } from "../../currencies/tenders/tender-core.js";
import { freezeRollTerms } from "../issuance/roll-delivery-core.js";
import { linkedVersions } from "../issuance/linked-versions.js";
import { quoteExchange } from "./quote-exchange.js";

/** Validate the GM's terms and freeze a preview without rolling, saving or paying. */
export async function preview(repository, details) {
  const { actorId, recipientId, description, descriptionFormat, selections } = details;

  if (!repository.isGM()) return { error: "Forbidden" };

  const text = parseDescription(description, descriptionFormat);
  const actor = repository.actor(actorId);
  const recipient = repository.user(recipientId);

  if (text === null) return { error: "InvalidInvoiceDescription" };
  if (!repository.owns(actor, recipient)) return { error: "InvalidRecipient" };

  const tenders = repository.tenders();
  const lines = collectPrice(selections, tenders);

  if (!lines) return { error: "InvalidDetails" };

  return prepareSnapshot(
    repository,
    { ...details, actor, recipient, description: text, lines },
    tenders,
  );
}

function exchangeFor(repository, details, rewards, tenders) {
  if (!repository.exchangeSettings) return;

  return quoteExchange(details, [...details.lines, ...rewards], tenders, {
    settings: repository.exchangeSettings(),
    visible: repository.currencyVisible,
    resolveRewards: repository.resolveRewards,
  });
}

async function prepareSnapshot(repository, details, tenders) {
  const { lines, rewardSelections = [] } = details;
  const pending = details.catalog?.rollPlan?.rewards ?? [];
  // Resolve the minimum grant now to freeze the source without rolling.
  const selections = [
    ...rewardSelections,
    ...pending.map(({ tenderId, uuid, secret }) => ({
      ...(uuid ? { uuid } : { tenderId }),
      ...(secret === true && { secret }),
      amount: 1,
    })),
  ];
  const resolved = selections.length ? await repository.resolveRewards(selections, tenders) : [];

  if (!resolved) return { error: "RewardSourceUnavailable" };

  const rewards = resolved.slice(0, rewardSelections.length);
  const catalog = freezeRollTerms(details.catalog, tenders, resolved.slice(rewards.length));

  if (details.catalog && !catalog) return { error: "CatalogTenderUnavailable" };
  if (!lines.length && !resolved.length && !catalog?.rollPlan?.charges.length)
    return { error: "InvalidDetails" };

  return {
    snapshot: createSnapshot({
      ...details,
      rewards,
      catalog,
      exchange: await exchangeFor(repository, details, rewards, tenders),
      linkedVersions:
        repository.currencyRevisions && linkedVersions(details, repository.currencyRevisions),
    }),
  };
}

export function retarget(repository, snapshot, actor, recipient) {
  if (!repository.isGM()) return { error: "Forbidden" };
  if (!repository.owns(actor, recipient)) return { error: "InvalidRecipient" };

  return {
    snapshot: createSnapshot({ ...snapshot, lines: priceLines(snapshot), actor, recipient }),
  };
}

/** Rebuild from current terms before issuing. An outdated preview must be reviewed again. */
export async function confirmQuote(repository, details, expected) {
  const prepared = await preview(repository, details);

  if (!prepared.error && expected && JSON.stringify(prepared.snapshot) !== JSON.stringify(expected))
    return { error: "CatalogPreviewChanged" };

  return prepared;
}
