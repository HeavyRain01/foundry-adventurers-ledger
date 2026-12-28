import { MODULE_ID } from "../../core/identity.js";

const RECEIPTS = "arrivalReceipts";

export const receipts = () => game.user.getFlag(MODULE_ID, RECEIPTS);

export const saveReceipts = (tokens) => game.user.setFlag(MODULE_ID, RECEIPTS, tokens);

export function browserCheckpoint(invoiceId) {
  const key = `${MODULE_ID}:reminders:${game.world.id}:${game.user.id}:${invoiceId}`;

  return {
    read: () => localStorage.getItem(key),
    save: (reminderId) => localStorage.setItem(key, reminderId),
  };
}
