export const SharedStatus = Object.freeze({
  PENDING: "pending",
  SCHEDULED: "scheduled",
  PAUSED: "paused",
  CANCELLED: "cancelled",
  SETTLING: "settling",
});

export const SharedAction = Object.freeze({
  APPROVE: "approve",
  APPROVE_FOR: "approveFor",
  WITHDRAW_VOTE: "withdrawVote",
  WITHDRAW_FOR: "withdrawFor",
  FINALIZE: "finalize",
  CHOOSE_LOOT: "chooseLoot",
  ROLL_LOOT: "rollLoot",
  ADJUST: "adjust",
  RESET_BALANCE: "resetBalance",
  RESET_LOOT: "resetLoot",
  SET_AUTO_BALANCE: "setAutoBalance",
  AGREE_ROLL: "agreeRoll",
  PROPOSE_ROLL: "proposeRoll",
  REROLL: "reroll",
  ACCEPT_PROPOSAL: "acceptProposal",
  DECLINE_PROPOSAL: "declineProposal",
  WITHDRAW_PROPOSAL: "withdrawProposal",
});
