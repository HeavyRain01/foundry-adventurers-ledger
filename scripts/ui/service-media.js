import { catalogJournals, openPlaceJournal } from "../catalog/foundry-catalog.js";
import { observe, translate } from "./dialogs.js";
import { openArtworkPreview } from "./artwork-preview.js";

function bindArtworkPreview(section, field) {
  const trigger = section.querySelector("[data-preview-artwork]");
  trigger?.addEventListener("click", () => {
    if (!field.value) return;
    const name = section.closest(".invoices-service-form").querySelector('[name="name"]').value;
    observe(
      openArtworkPreview(trigger, field.value, name.trim() || translate("PreviewServiceArtwork")),
    );
  });
  return trigger;
}

function selectImage(field, path, button) {
  field.value = path;
  field.dispatchEvent(new Event("change", { bubbles: true }));
  button.focus();
}

function bindImageRestore(section, field, button) {
  const restore = section.querySelector("[data-restore-image]");
  restore?.addEventListener("click", () => selectImage(field, "", button));
  return restore;
}

export function bindImage(section, name = "image") {
  const field = section.querySelector(`[name="${name}"]`);
  const button = section.querySelector("[data-service-image]");
  const preview = section.querySelector("[data-service-image-preview]");
  const filename = section.querySelector("[data-service-image-path]");
  const trigger = bindArtworkPreview(section, field);
  const restore = bindImageRestore(section, field, button);
  const sync = () => {
    const image = field.value || preview.dataset.fallbackSrc;
    if (restore) restore.hidden = !field.value;
    preview.hidden = !image;
    if (trigger) trigger.hidden = !field.value;
    if (image) preview.src = image;
    button.textContent = translate(field.value ? "CatalogChangeImage" : "CatalogChooseImage");
    if (filename) filename.textContent = image?.split("/").pop() || translate("CatalogNoImage");
  };
  button.addEventListener("click", () => {
    const picker = new foundry.applications.apps.FilePicker.implementation({
      type: "image",
      current: field.value,
      callback: (path) => selectImage(field, path, button),
    });
    observe(picker.browse());
  });
  field.addEventListener("change", sync);
  sync();
}

function journalDropId(event) {
  const { type, uuid } = foundry.applications.ux.TextEditor.implementation.getDragEventData(event);
  return type === "JournalEntry" ? /^JournalEntry\.([^.]+)$/.exec(uuid)?.[1] : null;
}

function visibleJournal(journalId) {
  return catalogJournals().find((journal) => journal.id === journalId);
}

function chooseJournal(journalId, setJournal, open) {
  const journal = visibleJournal(journalId);
  if (!journal) return ui.notifications.warn(translate("CatalogJournalUnavailable"));
  setJournal(journalId, journal);
  open.focus();
}

function bindJournal(section) {
  const field = section.querySelector('[name="journalId"]');
  const drop = section.querySelector("[data-service-journal-drop]");
  const picker = section.querySelector("[data-service-journal-picker]");
  const empty = section.querySelector("[data-service-journal-empty]");
  const linked = section.querySelector("[data-service-journal-linked]");
  const open = section.querySelector("[data-service-journal-open]");
  const remove = section.querySelector("[data-service-journal-remove]");
  const setJournal = (journalId, journal = visibleJournal(journalId)) => {
    field.value = journalId ?? "";
    empty.hidden = Boolean(field.value);
    linked.hidden = !field.value;
    open.textContent = journal?.name ?? translate("Unavailable");
    open.disabled = !journal;
    remove.hidden = !field.value;
    if (picker) picker.value = "";
  };
  const choose = (journalId) => chooseJournal(journalId, setJournal, open);
  picker?.addEventListener("change", () => choose(picker.value));
  remove.addEventListener("click", () => {
    setJournal(null);
    (picker ?? drop).focus();
  });
  open.addEventListener("click", () => observe(openPlaceJournal(field.value)));
  bindJournalDrop(drop, choose);
  setJournal(field.value);
}

function bindJournalDrop(drop, choose) {
  drop.addEventListener("paste", (event) => {
    const match = /^JournalEntry\.([^.\s]+)$/.exec(
      event.clipboardData?.getData("text/plain").trim(),
    );
    if (!match) return;
    event.preventDefault();
    choose(match[1]);
  });
  drop.addEventListener("dragover", (event) => event.preventDefault());
  drop.addEventListener("drop", (event) => {
    event.preventDefault();
    choose(journalDropId(event));
  });
}

export function bindServiceMedia(element) {
  const section = element.querySelector("[data-service-media]");
  if (!section) return;
  bindImage(section);
  bindJournal(section);
}
