export function preserveNativeNavigation(element) {
  // Foundry's canvas bindings also listen for these keys on the window.
  element.addEventListener("keydown", (event) => {
    if (event.key === "Tab" || (event.key === " " && event.target.closest("button")))
      event.stopPropagation();
  });
}
