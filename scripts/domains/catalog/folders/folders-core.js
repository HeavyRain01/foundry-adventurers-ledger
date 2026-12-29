function indexFolders(root, folders) {
  const tree = new Map([[root.id, { ...root, depth: 0, count: 0, children: [] }]]);
  const groups = new Map();

  for (const folder of folders) {
    if (!groups.has(folder.parent)) groups.set(folder.parent, []);
    groups.get(folder.parent).push(folder);
  }
  // Map iteration visits each newly indexed child after its parent.
  for (const parent of tree.values()) {
    for (const folder of groups.get(parent.id) ?? []) {
      if (tree.has(folder.id)) continue;

      const node = { ...folder, depth: parent.depth + 1, count: 0, children: [] };

      parent.children.push(node);
      tree.set(node.id, node);
    }
    parent.children.sort((first, second) => first.name.localeCompare(second.name));
  }

  return tree;
}

export function folderIndex(root, folders, entries) {
  const tree = indexFolders(root, folders);
  const items = new Map();

  for (const entry of entries) {
    let node = tree.get(entry.parent) ?? tree.get(root.id);

    items.set(entry.id, { ...entry, parent: node.id });
    while (node) {
      node.count++;
      node = tree.get(node.parent);
    }
  }

  return { tree, items, rootId: root.id };
}

export function folderLevel(index, recordId, eligibleOnly = false) {
  const { tree, rootId } = index;
  const current = tree.get(recordId) ?? tree.get(rootId);
  const trail = [];

  for (let node = current; node; node = tree.get(node.parent)) trail.unshift(node);

  const visible = (node) => !eligibleOnly || node.count > 0;
  const folders = current.children.filter(visible).map((node) => ({
    ...node,
    subfolders: node.children.filter(visible).length,
  }));

  return { current, trail, folders };
}

export function moveError(index, source, targetId) {
  const target = index.tree.get(targetId);
  const live = (source.folder ? index.tree : index.items).get(source.id);

  if (!target || !live || source.id === index.rootId || live.parent !== source.parent)
    return "Folders.Stale";
  if (live.parent === targetId) return "Folders.Same";
  if (!source.folder) return null;
  for (let node = target; node; node = index.tree.get(node.parent))
    if (node.id === source.id) return "Folders.Cycle";

  return null;
}

export function folderSnapshot(index) {
  const folders = [];

  for (const node of index.tree.values()) {
    if (node.id !== index.rootId)
      folders.push({ id: node.id, name: node.name, parent: node.parent, color: node.color });
  }

  const placements = {};

  for (const entry of index.items.values())
    if (entry.parent !== index.rootId) placements[entry.id] = entry.parent;

  return { version: 1, folders, placements };
}

function promote(index, live) {
  for (const child of live.children) child.parent = live.parent;
  for (const item of index.items.values()) if (item.parent === live.id) item.parent = live.parent;
  index.tree.delete(live.id);
}

export function applyFolderChange(index, source, action, change) {
  const live = (source.folder ? index.tree : index.items).get(source.id);

  if (action === "create") {
    if (!index.tree.has(source.parent) || live || !source.folder) return "Folders.Stale";
  } else if (!live || live.id === index.rootId || live.parent !== source.parent)
    return "Folders.Stale";
  if (action === "move") {
    const error = moveError(index, source, change);

    if (!error) live.parent = change;

    return error;
  }
  if (!source.folder || (live && (live.name !== source.name || live.color !== source.color)))
    return "Folders.Stale";
  if (action === "delete") promote(index, live);
  else if (
    ["edit", "create"].includes(action) &&
    change.name.trim() &&
    /^#[a-f0-9]{6}$/i.test(change.color)
  )
    index.tree.set(source.id, {
      id: source.id,
      parent: source.parent,
      name: change.name.trim(),
      color: change.color,
    });
  else return "Folders.Stale";

  return null;
}

// Visit only this subtree, with nearer folders before deeper ones.
export function folderGroups(index, folderId, rows) {
  const current = index.tree.get(folderId) ?? index.tree.get(index.rootId);
  const buckets = new Map();

  for (const row of rows) {
    const parent = index.items.get(row.recordId ?? row.id)?.parent;

    if (!buckets.has(parent)) buckets.set(parent, []);
    buckets.get(parent).push(row);
  }

  const queue = [current],
    groups = [];

  for (const node of queue) {
    for (const child of node.children) queue.push(child);

    const entries = buckets.get(node.id);

    if (!entries) continue;
    groups.push({ id: node.id, depth: node.depth - current.depth, entries });
  }

  return groups;
}
