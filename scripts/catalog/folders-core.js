function indexFolders(root, folders) {
  const tree = new Map([[root.id, { ...root, depth: 0, count: 0, children: [] }]]);
  for (const depth of [1, 2]) {
    for (const folder of folders) {
      const parent = tree.get(folder.parent);
      if (parent?.depth !== depth - 1 || tree.has(folder.id)) continue;
      const node = { ...folder, depth, count: 0, children: [] };
      parent.children.push(node);
      tree.set(node.id, node);
    }
  }
  for (const node of tree.values())
    node.children.sort((first, second) => first.name.localeCompare(second.name));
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
  if (target.depth + 1 + Number(live.children.length > 0) > 2) return "Folders.Depth";
  return null;
}
