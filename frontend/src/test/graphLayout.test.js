import { describe, test, expect, vi } from 'vitest';
import { createGraphSimulation, capturePositions, restorePositions, layoutInput, settleLayout } from '../components/graphLayout.js';
import { layoutInBackground } from '../components/graphLayoutAsync.js';

function sample() {
  return {
    nodes: Array.from({ length: 12 }, (_, i) => ({ id: String(i), name: 'private metadata' })),
    links: Array.from({ length: 11 }, (_, i) => ({ source: '0', target: String(i + 1) })),
  };
}

describe('graph layout', () => {
  test('worker input contains topology only and does not mutate source', () => {
    const { nodes, links } = sample();
    const result = settleLayout(layoutInput(nodes, links));
    expect(result).toBeInstanceOf(Float64Array);
    expect(result.length).toBe(nodes.length * 4);
    expect(Array.from(result).every(Number.isFinite)).toBe(true);
    expect(nodes[0].x).toBeUndefined();
    expect(links[0].target).toBe('1');
    expect(layoutInput(nodes, links).nodes[0]).toEqual({ id: '0' });
  });

  test('worker and original 300-tick layout produce identical coordinates', () => {
    const { nodes, links } = sample();
    const positions = settleLayout(layoutInput(nodes, links));
    createGraphSimulation(nodes, links).tick(300);
    expect(positions).toEqual(capturePositions(nodes));
    const fresh = sample();
    restorePositions(fresh.nodes, positions);
    createGraphSimulation(fresh.nodes, fresh.links);
    expect(capturePositions(fresh.nodes)).toEqual(positions);
    fresh.nodes[0].x++;
    expect(capturePositions(fresh.nodes)).not.toEqual(positions);
  });

  test('fallback cancels pending computation', () => {
    vi.useFakeTimers();
    try {
      const { nodes, links } = sample(), done = vi.fn();
      const cancel = layoutInBackground(nodes, links, done);
      cancel();
      vi.runAllTimers();
      expect(done).not.toHaveBeenCalled();
    } finally { vi.useRealTimers(); }
  });

  test('fallback produces the same layout without mutating original nodes', async () => {
    const { nodes, links } = sample();
    const result = await new Promise(resolve => layoutInBackground(nodes, links, resolve));
    expect(result).toEqual(settleLayout(layoutInput(nodes, links)));
    expect(nodes[0].x).toBeUndefined();
  });
});


test('unresponsive worker falls back once, ignores late messages and cancels deadline', () => {
  vi.useFakeTimers();
  const workers = [];
  vi.stubGlobal('Worker', class {
    constructor() { workers.push(this); }
    postMessage() {}
    terminate = vi.fn();
  });
  try {
    const { nodes, links } = sample(), done = vi.fn();
    const cancel = layoutInBackground(nodes, links, done);
    const late = workers[0].onmessage;
    vi.advanceTimersByTime(30000);
    vi.runAllTimers();
    expect(workers[0].terminate).toHaveBeenCalledTimes(1);
    expect(done).toHaveBeenCalledTimes(1);
    late({data: new Float64Array(nodes.length*4)});
    expect(done).toHaveBeenCalledTimes(1);
    cancel();
    const stopped = vi.fn();
    layoutInBackground(nodes, links, stopped)();
    vi.runAllTimers();
    expect(stopped).not.toHaveBeenCalled();
  } finally { vi.unstubAllGlobals(); vi.useRealTimers(); }
});
