import { catalogTenders } from "../../../infrastructure/foundry/catalog/foundry-catalog.js";
import {
  rewardTerm,
  validRewardTerm,
} from "../../../domains/catalog/services/reward-terms-core.js";
import { filledCurrencyInputs } from "../../currencies/currency-amount.js";
import { translate } from "../../../infrastructure/foundry/client-messages.js";
import { selectedRewards } from "./reward-lines.js";

export function catalogRewards(root, parameters) {
  if (root.querySelector("[data-rewards] [data-loot-table-uuid] input:invalid")) return null;

  const rewards = selectedRewards(root).map(rewardTerm);
  const tenders = catalogTenders();
  const index = rewards.findIndex((line) => !validRewardTerm(line, parameters, tenders));

  if (index < 0) return rewards;

  const section = root.querySelector("[data-rewards]");
  const input = [
    ...filledCurrencyInputs(section),
    ...section.querySelectorAll('[data-reward-lines] [name="rewardAmount"]'),
  ][index];

  if (input && Object.hasOwn(rewards[index], "parameter")) {
    input.setAttribute("aria-invalid", "true");
    section.querySelector("[data-precision-feedback]").textContent =
      translate("InvalidRewardInput");
    input.focus();
  }

  return null;
}
