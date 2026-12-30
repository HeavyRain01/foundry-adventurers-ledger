import { observe } from "../../infrastructure/foundry/client-messages.js";

async function visibleSource(uuid, user) {
  if (!uuid || !user) return null;

  const doc = await foundry.utils.fromUuid(uuid).catch(() => null);

  if (!doc?.sheet || !["Item", "ActiveEffect"].includes(doc.documentName)) return null;

  const authority = doc.documentName === "ActiveEffect" ? doc.parent : doc;

  return authority?.visible && authority.testUserPermission(user, "OBSERVER") ? doc : null;
}

async function bindSource(slot, user) {
  const uuid = slot.dataset.invoiceSource;
  const doc = await visibleSource(uuid, user);

  if (!doc || !slot.isConnected) return;

  const link = doc.toAnchor({ name: slot.textContent, attrs: { href: "#" } });

  slot.replaceChildren(link);
  link.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    observe(openSource(slot, link, uuid, user));
  });
}

async function openSource(slot, link, uuid, user) {
  const doc = await visibleSource(uuid, user);

  if (!doc) {
    slot.textContent = link.textContent;
    slot.tabIndex = -1;
    slot.focus();

    return;
  }

  const sheet = doc.sheet;

  sheet.addEventListener?.("close", () => link.focus(), { once: true });
  await sheet.render({ force: true });
}

export function bindInvoiceSources(root, recipientId) {
  const user = game.users.get(recipientId);

  for (const slot of root.querySelectorAll("[data-invoice-source]"))
    observe(bindSource(slot, user));
}
