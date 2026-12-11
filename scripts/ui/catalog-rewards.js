import { catalogTenders } from "../catalog/foundry-catalog.js";
import { rewardTerm, validRewardTerm } from "../catalog/reward-terms-core.js";
import { filledCurrencyInputs } from "./currency-amount.js";
import { translate } from "./dialogs.js";
import { selectedRewards } from "./reward-lines.js";

export function catalogRewards(root, parameters) {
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
