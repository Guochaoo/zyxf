import { forceCenter, forceCollide, forceManyBody, forceLink, forceSimulation } from 'd3-force';

export const VIEW_W = 600;
export const VIEW_H = 420;
// Small neighborhood graphs are cheaper to compute than starting another thread.
export const LARGE_GRAPH_SIZE = 200;
const TICKS = 300;
const idOf = n => typeof n === 'object' ? n.id : n;

export function createGraphSimulation(nodes, links) {
  const degrees = new Map();
  for (const link of links) {
    for (const id of [idOf(link.source), idOf(link.target)]) {
      degrees.set(id, (degrees.get(id) || 0) + 1);
    }
  }
  return forceSimulation(nodes)
    .force('link', forceLink(links).id(n => n.id).distance(55).strength(0.5))
    .force('charge', forceManyBody().strength(-220))
    .force('center', forceCenter(VIEW_W / 2, VIEW_H / 2).strength(0.5))
    .force('collide', forceCollide(n => 4 + Math.sqrt(degrees.get(n.id) || 0) * 2.2).iterations(3))
    .stop();
}

export function capturePositions(nodes) {
  const positions = new Float64Array(nodes.length * 4);
  nodes.forEach((n, i) => positions.set([n.x, n.y, n.vx, n.vy], i * 4));
  return positions;
}

export function restorePositions(nodes, positions) {
  nodes.forEach((n, i) => {
    [n.x, n.y, n.vx, n.vy] = positions.subarray(i * 4, i * 4 + 4);
  });
}

// Send only topology, not filenames or file metadata, to the worker.
export function layoutInput(nodes, links) {
  return {
    nodes: nodes.map(n => ({ id: n.id })),
    links: links.map(l => ({ source: idOf(l.source), target: idOf(l.target) })),
  };
}

export function settleLayout({ nodes, links }) {
  createGraphSimulation(nodes, links).tick(TICKS);
  return capturePositions(nodes);
}

