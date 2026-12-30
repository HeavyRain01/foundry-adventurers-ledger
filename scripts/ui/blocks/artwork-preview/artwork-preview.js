export function openArtworkPreview(trigger, src, title) {
  const preview = new foundry.applications.apps.ImagePopout({ src, window: { title } });

  preview.addEventListener(
    "close",
    () => trigger.isConnected && trigger.focus({ preventScroll: true }),
    { once: true },
  );

  return preview.render({ force: true });
}

export function invoiceArtwork(snapshot, catalog = snapshot.catalog) {
  return snapshot.image || catalog?.variant?.image || catalog?.service?.image;
}
