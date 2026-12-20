import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  forceCenter,
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
} from 'd3-force';
import {
  VIEW_H,
  VIEW_W,
  buildDegrees,
  displayName,
  endpointId,
  nodeIdOf,
} from './graphUtils.js';

// 力导向图谱 SVG 画布：tick / 拖拽直写 DOM，避免逐帧 React reconcile。
export default function GraphCanvas({ nodes, links, currentId, onNavigate, height }) {
  const svgRef = useRef(null);
  const simRef = useRef(null);
  const dragRef = useRef(null);
  const [, setMounted] = useState(0);
  const [view, setView] = useState({ x: 0, y: 0, k: 1 });
  const [hovered, setHovered] = useState(null);
  const neighborsRef = useRef(new Set());
  const linkElsRef = useRef(null);
  const nodeElsRef = useRef(null);

  const degrees = useMemo(() => buildDegrees(links), [links]);
  const radiusOf = useCallback(
    (n) => 2 + Math.sqrt(degrees[n.id] || 0) * 2.2,
    [degrees]
  );
  const current = nodeIdOf(currentId);

  const applyPositions = useCallback(() => {
    const svg = svgRef.current;
    if (!svg) return;
    if (!linkElsRef.current || linkElsRef.current.length !== links.length) {
      linkElsRef.current = links.length ? [...svg.querySelectorAll('line[data-link]')] : [];
    }
    if (!nodeElsRef.current || nodeElsRef.current.size !== nodes.length) {
      nodeElsRef.current = new Map();
      if (nodes.length) {
        for (const el of svg.querySelectorAll('g[data-node]')) {
          nodeElsRef.current.set(el.getAttribute('data-node'), el);
        }
      }
    }
    for (let i = 0; i < links.length; i++) {
      const el = linkElsRef.current[i];
      if (!el) continue;
      const l = links[i];
      el.setAttribute('x1', l.source.x);
      el.setAttribute('y1', l.source.y);
      el.setAttribute('x2', l.target.x);
      el.setAttribute('y2', l.target.y);
    }
    for (const n of nodes) {
      const el = nodeElsRef.current?.get(n.id);
      if (el) el.setAttribute('transform', `translate(${n.x},${n.y})`);
    }
  }, [nodes, links]);

  useEffect(() => {
    simRef.current?.stop();
    setView({ x: 0, y: 0, k: 1 });
    setHovered(null);
    linkElsRef.current = null;
    nodeElsRef.current = null;
    if (nodes.length <= 1) {
      if (nodes[0]) {
        nodes[0].x = VIEW_W / 2;
        nodes[0].y = VIEW_H / 2;
      }
      setMounted((t) => t + 1);
      return undefined;
    }

    const sim = forceSimulation(nodes)
      .force(
        'link',
        forceLink(links)
          .id((d) => d.id)
          .distance(55)
          .strength(0.5)
      )
      .force('charge', forceManyBody().strength(-220))
      .force('center', forceCenter(VIEW_W / 2, VIEW_H / 2).strength(0.5))
      .force(
        'collide',
        forceCollide((n) => radiusOf(n) + 2).iterations(3)
      );
    sim.stop();
    sim.tick(300);
    sim.on('tick', applyPositions);
    sim.alpha(0.1).restart();
    simRef.current = sim;

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const n of nodes) {
      minX = Math.min(minX, n.x);
      maxX = Math.max(maxX, n.x);
      minY = Math.min(minY, n.y);
      maxY = Math.max(maxY, n.y);
    }
    if (minX !== Infinity) {
      const pad = 40;
      const k = Math.min(
        2.0,
        Math.max(
          0.35,
          (VIEW_W - pad * 2) / (maxX - minX + pad),
          (VIEW_H - pad * 2) / (maxY - minY + pad)
        )
      );
      setView({
        k,
        x: VIEW_W / 2 - ((minX + maxX) / 2) * k,
        y: VIEW_H / 2 - ((minY + maxY) / 2) * k,
      });
    }
    setMounted((t) => t + 1);

    return () => {
      sim.stop();
      sim.on('tick', null);
      simRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodes, links, applyPositions]);

  const onHover = useCallback(
    (id) => {
      setHovered(id);
      if (!id) return;
      const set = new Set([id]);
      for (const l of links) {
        const s = endpointId(l.source);
        const t = endpointId(l.target);
        if (s === id) set.add(t);
        if (t === id) set.add(s);
      }
      neighborsRef.current = set;
    },
    [links]
  );

  // 原生 non-passive wheel 监听，避免滚动图谱时连带滚页面。
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return undefined;
    const onWheel = (e) => {
      e.preventDefault();
      setView((v) => {
        const rect = el.getBoundingClientRect();
        if (!rect.width || !rect.height) return v;
        const factor = Math.exp(-e.deltaY * 0.0014);
        const k = Math.min(2.5, Math.max(0.25, v.k * factor));
        const cx = e.clientX - rect.left;
        const cy = e.clientY - rect.top;
        return {
          k,
          x: cx - ((cx - v.x) / v.k) * k,
          y: cy - ((cy - v.y) / v.k) * k,
        };
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const onBackgroundDown = useCallback(
    (e) => {
      if (e.button !== 0) return;
      dragRef.current = { mode: 'pan', startX: e.clientX, startY: e.clientY, startV: view, moved: 0 };
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    [view]
  );

  const onBackgroundMove = useCallback((e) => {
    const d = dragRef.current;
    if (!d || d.mode !== 'pan') return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = 1;
    if (d.moved) setView((v) => ({ ...v, x: d.startV.x + dx, y: d.startV.y + dy }));
  }, []);

  const onBackgroundUp = useCallback(() => {
    dragRef.current = null;
  }, []);

  const onNodeDown = useCallback((e, node) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const sim = simRef.current;
    dragRef.current = {
      mode: 'node',
      node,
      startX: e.clientX,
      startY: e.clientY,
      startNX: node.x,
      startNY: node.y,
      moved: 0,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
    if (sim) {
      sim.alphaTarget(0.3).restart();
      node.fx = node.x;
      node.fy = node.y;
    }
  }, []);

  const onNodeMove = useCallback(
    (e) => {
      const d = dragRef.current;
      if (!d || d.mode !== 'node') return;
      const dx = e.clientX - d.startX;
      const dy = e.clientY - d.startY;
      if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = 1;
      if (!d.moved) return;
      const k = view.k || 1;
      const node = d.node;
      node.fx = d.startNX + dx / k;
      node.fy = d.startNY + dy / k;
      node.x = node.fx;
      node.y = node.fy;
      applyPositions();
    },
    [view.k, applyPositions]
  );

  const onNodeUp = useCallback(
    (_e, node) => {
      const d = dragRef.current;
      dragRef.current = null;
      const sim = simRef.current;
      if (sim) {
        sim.alphaTarget(0);
        node.fx = null;
        node.fy = null;
      }
      if (d && !d.moved) onNavigate(node);
    },
    [onNavigate]
  );

  const showLabels = view.k > 1.2;
  const svgH = typeof height === 'number' ? `${height}px` : height;
  const positioned =
    nodes.length === 0 || nodes.every((n) => Number.isFinite(n.x) && Number.isFinite(n.y));

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
      className="kg-graph w-full cursor-grab select-none touch-none active:cursor-grabbing"
      style={{ height: svgH }}
      onPointerDown={onBackgroundDown}
      onPointerMove={onBackgroundMove}
      onPointerUp={onBackgroundUp}
      onPointerLeave={onBackgroundUp}
    >
      {positioned && (
        <g transform={`translate(${view.x},${view.y}) scale(${view.k})`}>
          {links.map((l, i) => {
            const s = endpointId(l.source);
            const t = endpointId(l.target);
            const active = hovered && (neighborsRef.current.has(s) || neighborsRef.current.has(t));
            const dim = hovered && !active;
            return (
              <line
                key={`l-${i}`}
                data-link=""
                x1={l.source.x}
                y1={l.source.y}
                x2={l.target.x}
                y2={l.target.y}
                stroke={hovered ? 'var(--ink)' : 'var(--line-strong)'}
                strokeWidth={1}
                opacity={dim ? 0.05 : hovered ? 0.7 : 0.5}
              />
            );
          })}
          {nodes.map((n) => {
            const r = radiusOf(n);
            const dim = hovered && !neighborsRef.current.has(n.id);
            const isFolder = n.type === 'folder';
            const isCurrent = n.id === current;
            return (
              <g
                key={n.id}
                data-node={n.id}
                transform={`translate(${n.x},${n.y})`}
                style={{ cursor: 'pointer', opacity: dim ? 0.12 : 1, transition: 'opacity 150ms' }}
                onPointerDown={(e) => onNodeDown(e, n)}
                onPointerMove={onNodeMove}
                onPointerUp={(e) => onNodeUp(e, n)}
                onMouseEnter={() => onHover(n.id)}
                onMouseLeave={() => onHover(null)}
              >
                {isCurrent && (
                  <circle r={r + 3} fill="none" stroke="var(--ink)" strokeWidth={1.2} opacity={0.5} />
                )}
                <circle
                  r={r}
                  fill={isFolder ? 'var(--ink)' : 'var(--surface)'}
                  stroke={isFolder ? 'var(--ink)' : 'var(--line-strong)'}
                  strokeWidth={1}
                />
                {(hovered === n.id || showLabels) && (
                  <text
                    y={-r - 6}
                    textAnchor="middle"
                    fontSize={10}
                    strokeWidth={3}
                    paintOrder="stroke"
                    style={{
                      fill: 'var(--ink)',
                      stroke: 'var(--kg-label-stroke)',
                      pointerEvents: 'none',
                    }}
                  >
                    {displayName(n.name)}
                  </text>
                )}
              </g>
            );
          })}
        </g>
      )}
    </svg>
  );
}
