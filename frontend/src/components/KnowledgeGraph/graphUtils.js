// 知识图谱纯图数据工具（无 React / DOM 依赖，便于单测复用）。

export const VIEW_W = 600;
export const VIEW_H = 420;

// 节点 id 约定：文件夹 `f<id>`（根为 f0），文件 `file<id>`。
export const nodeIdOf = (currentId) => (currentId ? `f${currentId}` : 'f0');

// d3-force 模拟后会把 link.source/target 从字符串 id 就地改写为节点对象，取端点 id 前先归一化。
export const endpointId = (n) => (typeof n === 'object' ? n.id : n);

export function buildGraph(tree, rootFiles, rootName) {
  const nodes = [{ id: 'f0', name: rootName, type: 'folder', isRoot: true }];
  const links = [];
  const walk = (folder, parentId) => {
    const fid = `f${folder.id}`;
    nodes.push({ id: fid, name: folder.name, type: 'folder' });
    links.push({ source: parentId, target: fid });
    for (const c of folder.children || []) walk(c, fid);
    for (const f of folder.files || []) {
      nodes.push({ id: `file${f.id}`, name: f.name, type: 'file', meta: f });
      links.push({ source: fid, target: `file${f.id}` });
    }
  };
  for (const t of tree || []) walk(t, 'f0');
  for (const f of rootFiles || []) {
    nodes.push({ id: `file${f.id}`, name: f.name, type: 'file', meta: f });
    links.push({ source: 'f0', target: `file${f.id}` });
  }
  return { nodes, links };
}

// 局部子图：仅保留当前节点与直接邻居，返回拷贝 + 归一化字符串 id（防止 d3-force 就地污染 fullGraph）。
export function localSubgraph(nodes, links, currentId) {
  const current = nodeIdOf(currentId);
  const ids = new Set([current]);
  for (const l of links) {
    const s = endpointId(l.source);
    const t = endpointId(l.target);
    if (s === current) ids.add(t);
    if (t === current) ids.add(s);
  }
  return {
    nodes: nodes.filter((n) => ids.has(n.id)).map((n) => ({ ...n })),
    links: links
      .filter((l) => ids.has(endpointId(l.source)) && ids.has(endpointId(l.target)))
      .map((l) => ({ ...l, source: endpointId(l.source), target: endpointId(l.target) })),
  };
}

export function buildDegrees(links) {
  const deg = {};
  for (const l of links) {
    const s = endpointId(l.source);
    const t = endpointId(l.target);
    deg[s] = (deg[s] || 0) + 1;
    deg[t] = (deg[t] || 0) + 1;
  }
  return deg;
}

export function displayName(name) {
  const s = String(name || '');
  return s.length > 16 ? `${s.slice(0, 16)}…` : s;
}
