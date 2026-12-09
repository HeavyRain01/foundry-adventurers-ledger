import { bindQuoteDescription } from "./quote-description.js";

export function bindServiceDetails(form, service) {
  const { serviceId, attachmentId, variantId, title } = form.elements;
  const layout = form.querySelector(".invoices-transaction-details");
  const setDescription = bindQuoteDescription(form);
  function syncSource() {
    const fields = Object.fromEntries(
      [serviceId, attachmentId, variantId].map((field) => [field.name, field.value]),
    );
    const source = service.termsFor(fields)?.source;
    delete form.dataset.descriptionEdited;
    setDescription(source);
  }
  function selectService() {
    layout.hidden = !serviceId.value;
    form.querySelector(".invoices-transaction-terms").hidden = !serviceId.value;
    title.value = serviceId.selectedOptions[0]?.dataset.name ?? "";
    syncSource();
  }
  title.addEventListener("blur", () => {
    if (!title.value.trim()) title.value = serviceId.selectedOptions[0]?.dataset.name ?? "";
  });
  serviceId.addEventListener("change", selectService);
  for (const field of [attachmentId, variantId]) field.addEventListener("change", syncSource);
  selectService();
}
