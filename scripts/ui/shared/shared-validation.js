import { partyProblems } from "../../domains/transactions/shared/terms/shared-draft-core.js";
import { chosenPairs } from "./shared-composer.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";

function selector(issue) {
  switch (issue) {
    case "MoreActors":
    case "DuplicateActor":
    case "InvalidRecipient":
      return "[data-recipient-picker]";
    case "OnceOnly":
      return '[data-schedule-mode] [value="now"]';
    case "SecretLoot":
      return "[data-rewards] [data-secret-reward]:checked";
    case "Effect":
    case "RandomLoot":
    case "RewardLimit":
      return "[data-rewards]";
    default:
      return "[data-catalog-prices]";
  }
}

export function sharedErrors(form, issues) {
  const host = form.closest("[data-shared-mode]");

  return issues.map((issue) => ({
    message: translate(issue === "MissingTransactionTerms" ? issue : "Shared." + issue),
    fields: [host.querySelector(selector(issue)) ?? host.querySelector("[data-recipient-picker]")],
  }));
}

export function sharedDraftErrors(form, { rewardSelections }) {
  const host = form.closest("[data-shared-mode]");
  const issues = partyProblems(chosenPairs(form));

  if (rewardSelections.some((line) => line.lootTableUuid)) issues.push("RandomLoot");
  if (rewardSelections.some((line) => line.secret && !line.lootTableUuid))
    issues.push("SecretLoot");
  if (host.querySelector('[data-schedule-mode] [value="repeat"]:checked')) issues.push("OnceOnly");

  return sharedErrors(form, issues);
}
