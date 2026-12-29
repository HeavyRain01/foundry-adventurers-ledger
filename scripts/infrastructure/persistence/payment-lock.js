import { MODULE_ID } from "../../core/identity.js";
import { invoiceJournalFolder, isGmJournal } from "../foundry/journals/foundry-journals.js";
import { LOCK_FLAG } from "./journals/journal-records-core.js";

const ATTEMPTS = 35;
const ABANDONED_AGE = 60_000;

export function fetchWorldDocuments(documentClass, query = {}) {
  return documentClass.database.get(documentClass, { query }, game.user);
}

async function actorScope(actorId) {
  const input = new TextEncoder().encode(`${MODULE_ID}:${game.world.id}:${actorId}`);
  const digest = await crypto.subtle.digest("SHA-256", input);

  return btoa(String.fromCharCode(...new Uint8Array(digest)));
}

async function listPaymentLocks() {
  const records = await fetchWorldDocuments(foundry.documents.JournalEntry);

  return records.filter((record) => record.getFlag(MODULE_ID, LOCK_FLAG) && isGmJournal(record));
}

async function releaseClaim(claim) {
  if (!(await claim.delete())) throw Error("Could not release the actor payment reservation.");
}

async function claimActor(scope, label, task) {
  const claim = await foundry.documents.JournalEntry.create({
    name: label,
    folder: await invoiceJournalFolder("reservations"),
    ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE },
    flags: { [MODULE_ID]: { [LOCK_FLAG]: scope } },
  });

  if (!claim) throw Error("Could not reserve the actor for invoice payment.");
  try {
    // Publish an independent claim, then enter only if a fresh server read finds no rival.
    const claims = (await listPaymentLocks()).filter(
      (record) => record.getFlag(MODULE_ID, LOCK_FLAG) === scope,
    );

    if (claims.length !== 1 || claims[0].id !== claim.id) return false;
    await task();

    return true;
  } finally {
    await releaseClaim(claim);
  }
}

export async function tryWorldLock(scope, label, task) {
  const lock = await actorScope(scope);

  if (await claimActor(lock, label, task)) return true;
  // Simultaneous claims can both back off. Only the active GM retries the tie.
  if (game.user.id !== game.users.activeGM?.id) return false;
  await new Promise((resolve) => setTimeout(resolve, 300));

  return game.user.isGM && claimActor(lock, label, task);
}

export async function withActorLock(actorId, label, isAuthority, task) {
  const scope = await actorScope(actorId);

  for (let attempt = 0; attempt < ATTEMPTS && isAuthority(); attempt++) {
    if (await claimActor(scope, label, task)) return;
    await new Promise((resolve) => setTimeout(resolve, 250 + Math.random() * 250));
  }
  if (isAuthority()) throw Error("The actor still has a payment reservation.");
}

export async function releaseAbandonedLocks() {
  if (!game.user.isGM) return "Forbidden";
  if (game.users.some((user) => user.isGM && user.active && user.id !== game.user.id))
    return "OtherGMsActive";

  const cutoff = Date.now() - ABANDONED_AGE;
  const claims = (await listPaymentLocks()).filter(
    (claim) => claim.toObject()._stats.createdTime < cutoff,
  );

  for (const claim of claims) await releaseClaim(claim);

  return claims.length ? "ReservationsReleased" : "NoOldReservations";
}
