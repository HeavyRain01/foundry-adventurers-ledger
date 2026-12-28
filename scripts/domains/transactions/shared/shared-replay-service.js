import { SharedStatus } from "./shared-options-core.js";
import { currentLootAction } from "./loot/party-loot-core.js";
import { createSharedQuoteService } from "./shared-quote-service.js";

export function pendingResponse(current, action) {
  return (
    current?.status === SharedStatus.PENDING &&
    current.id === action.quoteId &&
    (current.revision === action.revision || currentLootAction(current, action))
  );
}

// Keep later messages for a busy quote in order without blocking other quotes.
// The retry goes through the same author, permission and revision checks.
export async function replayShared(repository, messages, receive) {
  const deferred = [];
  const busy = new Set();
  let blocked;

  async function withIssuanceLock(scope, task) {
    if (busy.has(scope) || !(await repository.tryIssuanceLock(scope, task))) {
      busy.add(scope);
      blocked = true;
    }
  }

  const service = createSharedQuoteService({ ...repository, withIssuanceLock });

  for (const message of messages) {
    if (!repository.isAuthority()) break;
    blocked = false;
    await receive(service, message);
    if (blocked) deferred.push(message);
  }

  return deferred;
}
