/** One interactive invoice. Order the private view receipt before the player's decision. */
export function createInvoiceResponseController(invoice, service, view) {
  let open = true;
  let busy = false;
  let receipt;

  async function respond(decision, amounts, comment, tender, tip) {
    if (!open || busy) return false;
    busy = true;
    try {
      await receipt;
      if (!open) return false;

      const choice = { decision, amounts, comment, tender, ...(tip && { tip }) };
      const sent = await service.submit(invoice, choice, () => open);

      if (!open) return false;
      if (sent) view.sent();
      else view.refused();

      return sent;
    } finally {
      busy = false;
    }
  }

  return {
    respond,
    opened: () => open && (receipt ??= service.recordView(invoice)),
    close() {
      open = false;
      view.close();
    },
  };
}
