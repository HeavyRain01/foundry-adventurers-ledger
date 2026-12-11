const MIN_BYTES = 1024;
const MAX_EDITS = 64;
const LOOKAHEAD = 1024;
const ANCHOR = 32;
const encoder = new TextEncoder();

function storedSize(change) {
  return encoder.encode(JSON.stringify(change)).length;
}

// Find a short exact match beyond the edit without scanning the entire document
// for every difference. A missed match only makes the replacement span longer.
function nextMatch(before, after, left, right, endLeft, endRight) {
  const anchors = new Map();
  const limit = Math.min(endLeft - ANCHOR, left + LOOKAHEAD);
  for (let index = limit; index >= left; index--)
    anchors.set(before.slice(index, index + ANCHOR), index);
  const stop = Math.min(endRight - ANCHOR, right + LOOKAHEAD);
  for (let index = right; index <= stop; index++) {
    const match = anchors.get(after.slice(index, index + ANCHOR));
    if (match !== undefined) return [match, index];
  }
  return [endLeft, endRight];
}

// All offsets refer to the unmodified original string, in JS UTF-16 units.
function changedSpans(before, after) {
  let endLeft = before.length;
  let endRight = after.length;
  while (endLeft && endRight && before[endLeft - 1] === after[endRight - 1]) {
    endLeft--;
    endRight--;
  }
  const edits = [];
  let left = 0;
  let right = 0;
  while (left < endLeft || right < endRight) {
    while (left < endLeft && right < endRight && before[left] === after[right]) {
      left++;
      right++;
    }
    if (left === endLeft && right === endRight) break;
    const [resumeLeft, resumeRight] =
      edits.length === MAX_EDITS - 1
        ? [endLeft, endRight]
        : nextMatch(before, after, left, right, endLeft, endRight);
    edits.push([left, resumeLeft - left, after.slice(right, resumeRight)]);
    left = resumeLeft;
    right = resumeRight;
  }
  return edits;
}

export function replacementChange(path, before, after) {
  const full = [path, after];
  const description =
    path.at(-1) === "description" || (path.at(-2) === "source" && path.at(-1) === "text");
  if (!description || typeof before !== "string" || typeof after !== "string") return full;
  if (encoder.encode(after).length < MIN_BYTES) return full;
  const delta = [path, changedSpans(before, after), "text"];
  return storedSize(delta) <= storedSize(full) * 0.8 ? delta : full;
}

export function applyDescriptionPatch(before, edits) {
  if (typeof before !== "string" || !Array.isArray(edits) || edits.length > MAX_EDITS)
    throw new Error("Invalid description patch");
  const pieces = [];
  let cursor = 0;
  for (const [start, removed, inserted] of edits) {
    if (
      !Number.isSafeInteger(start) ||
      !Number.isSafeInteger(removed) ||
      start < cursor ||
      removed < 0 ||
      start + removed > before.length ||
      typeof inserted !== "string"
    )
      throw new Error("Invalid description edit");
    pieces.push(before.slice(cursor, start), inserted);
    cursor = start + removed;
  }
  return pieces.join("") + before.slice(cursor);
}
