const GROUP_DELAY_MS = 650;

export function groupArrivals(deliver, wait = GROUP_DELAY_MS) {
  const groups = new Map();
  const seen = new Set();

  return (arrival) => {
    const { key, invoiceId, recipient, open } = arrival;
    const token = JSON.stringify([invoiceId, recipient, arrival.reminderToken]);

    if (seen.has(token)) return;
    seen.add(token);

    const group = groups.get(key) ?? { invoices: new Set(), tokens: new Set() };

    group.invoices.add(invoiceId);
    for (const receipt of arrival.receipts ?? []) group.tokens.add(receipt);
    clearTimeout(group.timer);
    group.timer = setTimeout(() => {
      groups.delete(key);
      deliver(
        {
          recipient,
          open,
          ...(arrival.actor && { actor: arrival.actor }),
          ...(arrival.reminderToken && { reminder: true }),
          invoices: [...group.invoices],
        },
        group.tokens,
      );
    }, wait);
    groups.set(key, group);
  };
}

/** Own the debounce queue for a single viewer. Delivery precedes its
 * receipt. Neither chat rendering nor opening a link acknowledges an alert.
 */
export function createArrivalController(service, view, observe, wait) {
  async function deliver(group, tokens) {
    if (!service.current()) return;
    if (service.isGM) return view.whisper(group, service.current);
    await view.notify(group, visit, service.current);
    if (service.current()) await service.acknowledge(tokens);
  }

  const queue = groupArrivals((group, tokens) => observe(deliver(group, tokens)), wait);

  async function enqueue(rows) {
    const arrivals = await rows;

    if (service.current()) for (const row of arrivals) queue(row);
  }

  let activation = 0;

  async function visit(ids) {
    const turn = ++activation;
    const current = () => turn === activation && service.current();
    const target = await service.destination(ids);

    if (!current() || !target) return false;

    return view.open(target, current);
  }

  return {
    current: service.current,
    visit,
    resume: () => enqueue(service.resume()),
    issued: (...args) => enqueue(service.issued(...args)),
  };
}
