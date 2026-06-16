/**
 * Neo4j-Browser-style graph canvas.
 *
 * Renders the knowledge graph as an interactive SVG: coloured circular nodes
 * with captions, curved relationships with type labels and arrowheads, plus
 * pan, zoom, and node dragging. Selection highlights the node and its
 * immediate neighbourhood and dims the rest, mirroring the Neo4j Browser.
 */

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from "react";
import type { GraphEdge, GraphNode } from "@/lib/graph";
import { NODE_TYPES, DERIVATION_STYLES } from "@/lib/graph";
import { useForceLayout } from "./useForceLayout";

interface GraphCanvasProps {
  nodes: GraphNode[];
  edges: GraphEdge[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}

interface Transform {
  x: number;
  y: number;
  k: number;
}

const MIN_ZOOM = 0.2;
const MAX_ZOOM = 3;

export default function GraphCanvas({
  nodes,
  edges,
  selectedId,
  onSelect,
}: GraphCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 800, height: 600 });
  const [transform, setTransform] = useState<Transform>({ x: 0, y: 0, k: 1 });
  const [hoverId, setHoverId] = useState<string | null>(null);

  const { positions, settleId, setPosition, setPinned } = useForceLayout(
    nodes,
    edges,
    size.width,
    size.height
  );

  // Track container size.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0].contentRect;
      setSize({ width: rect.width, height: rect.height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Fit the settled graph into view (centre + zoom to bounding box).
  const fitToView = useCallback(() => {
    const pts = Object.values(positions);
    if (pts.length < 2 || !size.width || !size.height) return;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of pts) {
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x);
      maxY = Math.max(maxY, p.y);
    }
    const pad = 80;
    const w = maxX - minX + pad * 2;
    const h = maxY - minY + pad * 2;
    const k = Math.max(
      MIN_ZOOM,
      Math.min(MAX_ZOOM, Math.min(size.width / w, size.height / h))
    );
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    setTransform({
      k,
      x: size.width / 2 - cx * k,
      y: size.height / 2 - cy * k,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [positions, size.width, size.height]);

  // Auto-fit when a fresh layout settles.
  useEffect(() => {
    if (settleId > 0) fitToView();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settleId]);

  // Quick id → node lookup (used for edge geometry).
  const nodeById = useMemo(() => {
    const map = new Map<string, GraphNode>();
    for (const n of nodes) map.set(n.id, n);
    return map;
  }, [nodes]);

  // Neighbour map for highlight.
  const neighbours = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const e of edges) {
      if (!map.has(e.source)) map.set(e.source, new Set());
      if (!map.has(e.target)) map.set(e.target, new Set());
      map.get(e.source)!.add(e.target);
      map.get(e.target)!.add(e.source);
    }
    return map;
  }, [edges]);

  const activeId = hoverId ?? selectedId;
  const isDimmed = useCallback(
    (id: string) => {
      if (!activeId) return false;
      if (id === activeId) return false;
      return !neighbours.get(activeId)?.has(id);
    },
    [activeId, neighbours]
  );

  // --- Pan & zoom ---------------------------------------------------------
  const panState = useRef<{ x: number; y: number; tx: number; ty: number } | null>(null);
  const dragState = useRef<{ id: string } | null>(null);

  const onBackgroundPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.target !== e.currentTarget) return;
    onSelect(null);
    panState.current = { x: e.clientX, y: e.clientY, tx: transform.x, ty: transform.y };
    (e.currentTarget as SVGSVGElement).setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (dragState.current) {
      const rect = containerRef.current!.getBoundingClientRect();
      const x = (e.clientX - rect.left - transform.x) / transform.k;
      const y = (e.clientY - rect.top - transform.y) / transform.k;
      setPosition(dragState.current.id, x, y);
      return;
    }
    if (panState.current) {
      setTransform((t) => ({
        ...t,
        x: panState.current!.tx + (e.clientX - panState.current!.x),
        y: panState.current!.ty + (e.clientY - panState.current!.y),
      }));
    }
  };

  const endInteraction = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (dragState.current) {
      setPinned(dragState.current.id, true);
      dragState.current = null;
    }
    panState.current = null;
    try {
      (e.currentTarget as SVGSVGElement).releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  };

  const onNodePointerDown = (e: ReactPointerEvent<SVGGElement>, id: string) => {
    e.stopPropagation();
    onSelect(id);
    dragState.current = { id };
    (e.currentTarget.ownerSVGElement as SVGSVGElement).setPointerCapture(e.pointerId);
  };

  const onWheel = (e: ReactWheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const rect = containerRef.current!.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
    setTransform((t) => {
      const k = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, t.k * factor));
      const ratio = k / t.k;
      return { k, x: mx - (mx - t.x) * ratio, y: my - (my - t.y) * ratio };
    });
  };

  const zoomBy = (factor: number) => {
    const mx = size.width / 2;
    const my = size.height / 2;
    setTransform((t) => {
      const k = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, t.k * factor));
      const ratio = k / t.k;
      return { k, x: mx - (mx - t.x) * ratio, y: my - (my - t.y) * ratio };
    });
  };

  const fallback = (i: number) => {
    const angle = (i / Math.max(1, nodes.length)) * Math.PI * 2;
    return {
      x: size.width / 2 + Math.cos(angle) * 200,
      y: size.height / 2 + Math.sin(angle) * 200,
    };
  };

  return (
    <div ref={containerRef} className="relative h-full w-full overflow-hidden">
      <svg
        className="h-full w-full cursor-grab touch-none active:cursor-grabbing"
        onPointerDown={onBackgroundPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endInteraction}
        onPointerLeave={endInteraction}
        onWheel={onWheel}
      >
        <defs>
          {/* Subtle dotted background grid. */}
          <pattern
            id="grid-dots"
            width="26"
            height="26"
            patternUnits="userSpaceOnUse"
          >
            <circle cx="1.5" cy="1.5" r="1" fill="#cbd5e1" opacity="0.4" />
          </pattern>

          {/* One arrowhead per derivation style so arrows match their edge. */}
          {Object.values(DERIVATION_STYLES).map((d) => (
            <marker
              key={d.id}
              id={`arrow-${d.id}`}
              viewBox="0 0 10 10"
              refX="8.5"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 9 5 L 0 9 z" fill={d.color} />
            </marker>
          ))}

          {/* Soft drop shadow that lifts nodes off the canvas. */}
          <filter id="node-shadow" x="-50%" y="-50%" width="200%" height="200%">
            <feDropShadow
              dx="0"
              dy="1.5"
              stdDeviation="2.5"
              floodColor="#0f172a"
              floodOpacity="0.18"
            />
          </filter>

          {/* Radial sheen for a subtle 3-D look on each node. */}
          <radialGradient id="node-sheen" cx="35%" cy="30%" r="75%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.35" />
            <stop offset="55%" stopColor="#ffffff" stopOpacity="0.05" />
            <stop offset="100%" stopColor="#000000" stopOpacity="0.12" />
          </radialGradient>
        </defs>

        {/* Static dotted grid background. */}
        <rect width="100%" height="100%" fill="url(#grid-dots)" pointerEvents="none" />

        <g transform={`translate(${transform.x},${transform.y}) scale(${transform.k})`}>
          {/* Edges */}
          {edges.map((edge) => {
            const a = positions[edge.source];
            const b = positions[edge.target];
            if (!a || !b) return null;
            const dimmed =
              activeId !== null &&
              edge.source !== activeId &&
              edge.target !== activeId;
            const style = DERIVATION_STYLES[edge.derivation];

            // Geometry: stop the line at each node's edge (so the arrowhead
            // sits on the rim) and bow it slightly into a smooth arc.
            const ra = (NODE_TYPES[nodeById.get(edge.source)?.type ?? "Field"]?.radius ?? 18);
            const rb = (NODE_TYPES[nodeById.get(edge.target)?.type ?? "Field"]?.radius ?? 18);
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const len = Math.sqrt(dx * dx + dy * dy) || 1;
            const ux = dx / len;
            const uy = dy / len;
            const sx = a.x + ux * (ra + 1);
            const sy = a.y + uy * (ra + 1);
            const tx = b.x - ux * (rb + 4);
            const ty = b.y - uy * (rb + 4);
            // Perpendicular offset for the control point → gentle curve.
            const bow = Math.min(40, len * 0.14);
            const cx = (sx + tx) / 2 - uy * bow;
            const cy = (sy + ty) / 2 + ux * bow;
            const path = `M ${sx} ${sy} Q ${cx} ${cy} ${tx} ${ty}`;
            // Midpoint of the quadratic curve, for labels.
            const mx = 0.25 * sx + 0.5 * cx + 0.25 * tx;
            const my = 0.25 * sy + 0.5 * cy + 0.25 * ty;

            // Only label edges connected to the active node, to avoid clutter.
            const highlighted =
              activeId !== null &&
              (edge.source === activeId || edge.target === activeId);
            const showLabel = highlighted;
            const caption = edge.caption ?? edge.type;
            // Stronger/wider lines for higher-confidence relationships.
            const width = 1 + edge.confidence * 2.2 + (highlighted ? 1 : 0);
            const baseOpacity = 0.28 + edge.confidence * 0.45;
            const color = style?.color ?? "#cbd5e1";
            return (
              <g
                key={edge.id}
                opacity={dimmed ? 0.05 : highlighted ? 1 : baseOpacity}
              >
                <path
                  d={path}
                  fill="none"
                  stroke={color}
                  strokeWidth={width}
                  strokeLinecap="round"
                  strokeDasharray={style?.dashed ? "5 5" : undefined}
                  markerEnd={`url(#arrow-${style?.id ?? "structural"})`}
                />
                {showLabel && (
                  <g>
                    <rect
                      x={mx - (caption.length * 3 + 18)}
                      y={my - 16}
                      width={caption.length * 6 + 40}
                      height={15}
                      rx={7.5}
                      fill="#ffffff"
                      stroke={color}
                      strokeWidth={0.75}
                      opacity={0.95}
                    />
                    <text
                      x={mx}
                      y={my - 5}
                      textAnchor="middle"
                      className="select-none"
                      fontSize={9}
                      fontWeight={600}
                      fill="#334155"
                    >
                      {caption} · {Math.round(edge.confidence * 100)}%
                    </text>
                  </g>
                )}
              </g>
            );
          })}

          {/* Nodes */}
          {nodes.map((node, i) => {
            const pos = positions[node.id] ?? fallback(i);
            const def = NODE_TYPES[node.type];
            const dimmed = isDimmed(node.id);
            const selected = node.id === selectedId;
            const isActive = node.id === activeId;
            const r = def.radius;
            // Provenance encoding: solid border = direct from Salesforce /
            // human-confirmed; dashed = inferred or AI-synthesized.
            const provStatus = node.provenance?.status;
            const dashedBorder =
              provStatus === "inferred" || provStatus === "synthesized";
            // To keep the canvas readable, always caption Object nodes; caption
            // the rest only when zoomed in or when they are the active node.
            const showCaption =
              node.type === "Object" || isActive || transform.k >= 0.85;
            return (
              <g
                key={node.id}
                transform={`translate(${pos.x},${pos.y})`}
                opacity={dimmed ? 0.15 : 1}
                className="cursor-pointer"
                onPointerDown={(e) => onNodePointerDown(e, node.id)}
                onPointerEnter={() => setHoverId(node.id)}
                onPointerLeave={() => setHoverId(null)}
              >
                {/* Selection / hover halo. */}
                {isActive && (
                  <circle
                    r={r + (selected ? 7 : 5)}
                    fill="none"
                    stroke={def.color}
                    strokeWidth={selected ? 2.5 : 1.5}
                    opacity={selected ? 0.5 : 0.3}
                  />
                )}
                <circle
                  r={r}
                  fill={def.color}
                  stroke={selected ? "#0f172a" : def.ring}
                  strokeWidth={selected ? 3 : 1.5}
                  strokeDasharray={dashedBorder ? "4 3" : undefined}
                  filter="url(#node-shadow)"
                />
                {/* Glossy sheen overlay. */}
                <circle r={r} fill="url(#node-sheen)" pointerEvents="none" />
                {showCaption && (
                  <text
                    textAnchor="middle"
                    dy={r + 14}
                    fontSize={node.type === "Object" ? 11 : 10}
                    fontWeight={node.type === "Object" ? 700 : 500}
                    fill="#0f172a"
                    stroke="#f8fafc"
                    strokeWidth={3.5}
                    paintOrder="stroke"
                    className="select-none"
                  >
                    {truncate(node.label, 22)}
                  </text>
                )}
              </g>
            );
          })}
        </g>
      </svg>

      {/* Zoom / fit controls */}
      <div className="absolute right-3 top-3 flex flex-col gap-1.5">
        <button
          onClick={() => zoomBy(1.2)}
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 bg-white/95 text-gray-600 shadow-sm hover:bg-gray-50"
          title="Zoom in"
        >
          +
        </button>
        <button
          onClick={() => zoomBy(1 / 1.2)}
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 bg-white/95 text-gray-600 shadow-sm hover:bg-gray-50"
          title="Zoom out"
        >
          −
        </button>
        <button
          onClick={fitToView}
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 bg-white/95 text-[10px] font-semibold text-gray-600 shadow-sm hover:bg-gray-50"
          title="Fit to view"
        >
          FIT
        </button>
      </div>
    </div>
  );
}

function truncate(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}
