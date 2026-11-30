import { createGraphSimulation, capturePositions, layoutInput } from './graphLayout.js';

const TICKS = 300;
// Fall back to bounded batches if a worker cannot load (e.g. restrictive CSP).
// One D3 tick is indivisible, but never run all 300 ticks in one UI task.
export function layoutInBackground(nodes, links, done) {
  let cancelled = false, worker, timer;
  const input = () => layoutInput(nodes, links);
  function fallback() {
    if (cancelled) return;
    const { nodes: copy, links: edges } = input();
    const sim = createGraphSimulation(copy, edges);
    let remaining = TICKS;
    function batch() {
      if (cancelled) return;
      const start = performance.now();
      do {
        sim.tick();
        remaining--;
      } while (remaining && performance.now() - start < 8);
      if (remaining) timer = setTimeout(batch, 0);
      else done(capturePositions(copy));
    }
    timer = setTimeout(batch, 0);
  }
  try {
    if (typeof Worker === 'undefined') fallback();
    else {
      worker = new Worker(new URL('./graphLayout.worker.js', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }) => {
        worker.terminate();
        worker = undefined;
        if (cancelled) return;
        if (data instanceof Float64Array && data.length === nodes.length * 4) done(data);
        else fallback();
      };
      worker.onerror = event => {
        event.preventDefault();
        worker?.terminate();
        worker = undefined;
        fallback();
      };
      worker.postMessage(input());
    }
  } catch {
    worker?.terminate();
    worker = undefined;
    fallback();
  }
  return () => {
    cancelled = true;
    worker?.terminate();
    clearTimeout(timer);
  };
}
