import { createGraphSimulation, capturePositions, layoutInput } from './graphLayout.js';

const TICKS = 300;
const WORKER_TIMEOUT_MS = 30_000;
// Fall back to bounded batches if a worker cannot load (e.g. restrictive CSP).
// One D3 tick is indivisible, but never run all 300 ticks in one UI task.
export function layoutInBackground(nodes, links, done) {
  let cancelled = false, worker, timer, deadline;
  let fallbackStarted = false;
  function stopWorker() {
    clearTimeout(deadline);
    if (!worker) return;
    const active = worker;
    worker = undefined;
    active.onmessage = active.onerror = active.onmessageerror = null;
    active.terminate();
  }
  const input = () => layoutInput(nodes, links);
  function fallback() {
    if (cancelled || fallbackStarted) return;
    fallbackStarted = true;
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
      const active = worker;
      worker.onmessage = ({ data }) => {
        if (cancelled || worker !== active) return;
        stopWorker();
        if (data instanceof Float64Array && data.length === nodes.length * 4) done(data);
        else fallback();
      };
      const recover = event => {
        event?.preventDefault?.();
        if (cancelled || worker !== active) return;
        stopWorker();
        fallback();
      };
      worker.onerror = worker.onmessageerror = recover;
      deadline = setTimeout(() => recover(), WORKER_TIMEOUT_MS);
      worker.postMessage(input());
    }
  } catch {
    stopWorker();
    fallback();
  }
  return () => {
    cancelled = true;
    stopWorker();
    clearTimeout(timer);
  };
}
