export function bindComment(root) {
  const field = root.querySelector("[data-response-comment]");
  const error = root.querySelector("[data-comment-error]");

  error.id = `${root.id}-comment-error`;
  field.oninput = () => {
    if (field.value.trim()) clearCommentError(root);
  };
}

export function clearCommentError(root) {
  const field = root.querySelector("[data-response-comment]");

  root.querySelector("[data-comment-error]").hidden = true;
  field.removeAttribute("aria-invalid");
  field.removeAttribute("aria-describedby");
}

export function responseComment(root, decline) {
  const field = root.querySelector("[data-response-comment]");
  const comment = field.value.trim();

  if (decline && !comment) {
    const error = root.querySelector("[data-comment-error]");

    error.hidden = false;
    field.setAttribute("aria-describedby", error.id);
    field.setAttribute("aria-invalid", "true");
    field.focus();

    return null;
  }
  clearCommentError(root);

  return comment;
}
