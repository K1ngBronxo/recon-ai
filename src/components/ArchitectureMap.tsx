// The architecture map.
//
// A real 3D force-directed graph, not a picture of one. Nodes are the project's
// files and modules, edges are the import relationships the scanner actually
// found, and clicking a node opens that file's code.
//
// WHY FORCES AND NOT A FIXED LAYOUT
// The graph is whatever the project is: ten nodes or two thousand. A hand-placed
// layout only looks right for the graph it was drawn for, which is why the old
// Mermaid box diagram read as sloppy on unfamiliar code. A force simulation
// produces something readable at any size, and it is computed here rather than
// fetched, so it works offline.
//
// IMPLEMENTATION NOTES
//   * three.js is loaded with a dynamic `import()` so it lands in its own chunk.
//     The landing page and the rest of the workspace never pay for it.
//   * Nodes are drawn with `Points` using a generated soft sprite, which is far
//     cheaper than one mesh per node and gives the glow for free.
//   * Labels are HTML positioned from projected coordinates rather than sprites:
//     real text, crisp at any zoom, and selectable.
//   * Hit testing is done in screen space against projected positions, because a
//     `Points` raycast would need a per-node radius that changes with zoom anyway.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Boxes, Download, ExternalLink, FileCode2, Flame, Loader2, Pause, Play, RotateCcw } from "lucide-react";
import type { ModuleGraphNode, ProjectAnalysis } from "../lib/types";
import { cn } from "./ui";

/**
 * Node kinds get distinct sizes, not rainbow colours: the Obsidian-graph look
 * is monochrome — near-white dots on near-black, meaning carried by size and
 * labels. Heat mode (the Flame toggle) is where colour returns.
 */
const KIND_COLOR = {
  entry: { core: "#ffffff", glow: "rgba(255,255,255,0.5)" },
  dir: { core: "#c3c8d4", glow: "rgba(195,200,212,0.4)" },
  file: { core: "#8f96a5", glow: "rgba(143,150,165,0.35)" },
  hot: { core: "#e6e9f0", glow: "rgba(230,233,240,0.45)" },
} as const;

type NodeKind = keyof typeof KIND_COLOR;

interface GraphNode {
  id: string;
  label: string;
  path: string;
  kind: NodeKind;
  weight: number;
  /** Kept import edges pointing at this node — the hub signal. */
  fanIn: number;
  /** Kept import edges leaving this node. */
  fanOut: number;
  /** 3D position, mutated by the simulation. */
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
}

interface GraphEdge {
  a: number;
  b: number;
}

/**
 * Classify a node for colouring.
 *
 * "hot" is a high fan-in file: many things import it, so it is load-bearing and
 * worth looking at first. That is the same signal `rank.ts` ranks on.
 */
function classify(node: ModuleGraphNode, fanIn: number): NodeKind {
  if (node.entry) return "entry";
  if (node.path.endsWith("/") || !/\.[a-z0-9]+$/i.test(node.path)) return "dir";
  if (fanIn >= 3) return "hot";
  return "file";
}

function buildGraph(nodes: ModuleGraphNode[]): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const index = new Map<string, number>();
  // Fan-in is counted over the edges we actually keep, so the colour matches
  // what the viewer can see.
  const kept: GraphEdge[] = [];

  const usable = nodes
    .filter((n) => typeof n?.path === "string" && n.path)
    // A legend with two thousand labels is not a map. Cap it and say so.
    .slice(0, 220);

  usable.forEach((n, i) => index.set(n.path, i));

  const out: GraphNode[] = usable.map((n) => {
    // Spiral seeding beats random: the initial state already reads as a graph,
    // so the first frame is not a blob.
    const i = index.get(n.path)!;
    const t = i * 0.7;
    const r = 14 * Math.sqrt(i + 1);
    return {
      id: n.path,
      label: n.path.split("/").pop() || n.path,
      path: n.path,
      kind: "file",
      weight: Math.max(1, Math.min(6, 1 + Math.log2(1 + (n.fanOut ?? 0)))),
      fanIn: 0,
      fanOut: 0,
      x: r * Math.cos(t),
      y: ((i % 7) - 3) * 2.4,
      z: r * Math.sin(t),
      vx: 0,
      vy: 0,
      vz: 0,
    };
  });

  for (const n of usable) {
    const from = index.get(n.path);
    if (from === undefined) continue;
    for (const target of n.imports ?? []) {
      const to = index.get(target);
      if (to === undefined || to === from) continue;
      kept.push({ a: from, b: to });
      if (kept.length > 900) break;
    }
    if (kept.length > 900) break;
  }

  const fanIn = new Map<number, number>();
  const fanOut = new Map<number, number>();
  for (const e of kept) {
    fanIn.set(e.b, (fanIn.get(e.b) ?? 0) + 1);
    fanOut.set(e.a, (fanOut.get(e.a) ?? 0) + 1);
  }
  usable.forEach((n, i) => {
    if (!out[i]) return;
    out[i].kind = classify(n, fanIn.get(i) ?? 0);
    out[i].fanIn = fanIn.get(i) ?? 0;
    out[i].fanOut = fanOut.get(i) ?? 0;
  });

  return { nodes: out, edges: kept };
}

/** A mostly-solid dot with a soft edge — Obsidian's nodes are circles, not glows. */
function makeSpriteCanvas(): HTMLCanvasElement {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.55, "rgba(255,255,255,0.95)");
  g.addColorStop(0.8, "rgba(255,255,255,0.3)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}        const LEGEND: Array<{ kind: NodeKind; label: string }> = [
  { kind: "entry", label: "Entry point" },
  { kind: "hot", label: "Hub — 3+ importers" },
  { kind: "dir", label: "Module" },
  { kind: "file", label: "File" },
];

export function ArchitectureMap({
  analysis,
  onOpenFile,
  className,
}: {
  analysis: ProjectAnalysis;
  /** Click a node to open its code. */
  onOpenFile: (path: string) => void;
  className?: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasHostRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "empty" | "error">("loading");
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  /** Colour by node kind (off) or by file weight on a cold→hot ramp (on). */
  const [heat, setHeat] = useState(false);
  const [hoverInfo, setHoverInfo] = useState<{ id: string; x: number; y: number; path: string; fanIn: number; fanOut: number } | null>(null);
  const [labels, setLabels] = useState<Array<{ id: string; x: number; y: number; label: string; kind: NodeKind; visible: boolean }>>([]);

  const graph = useMemo(() => buildGraph(analysis.moduleGraph ?? []), [analysis.moduleGraph]);

  /** Repo coordinates for "Open in GitHub", only present on GitHub imports. */
  const ghRepo = useMemo(() => {
    if (analysis.kind !== "github") return null;
    const m = /GitHub \((.+)\)/.exec(analysis.label ?? "");
    return { repo: analysis.name, branch: m?.[1] || "main" };
  }, [analysis.kind, analysis.name, analysis.label]);

  // Refs the animation loop reads directly, so it never re-runs on state change.
  const api = useRef<{
    reset: () => void;
    toSvg: () => string;
    toPng: () => Promise<Blob | null>;
  } | null>(null);
  const selectedRef = useRef<string | null>(null);
  selectedRef.current = selected;
  const hoveredRef = useRef<string | null>(null);
  hoveredRef.current = hovered;
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const heatRef = useRef(heat);
  heatRef.current = heat;
  const hoverInfoRef = useRef<typeof hoverInfo>(null);
  hoverInfoRef.current = hoverInfo;

  const openFile = useCallback(
    (path: string) => {
      onOpenFile(path);
    },
    [onOpenFile]
  );

  useEffect(() => {
    if (!graph.nodes.length) {
      setStatus("empty");
      return;
    }
    let disposed = false;
    let cleanup: (() => void) | null = null;

    (async () => {
      try {
        // Dynamic import: three.js is a large dependency and most sessions never
        // open this tab.
        const THREE = await import("three");
        if (disposed) return;

        const host = canvasHostRef.current;
        if (!host) return;

        const nodes = graph.nodes;
        const edges = graph.edges;

        // Adjacency for neighbour highlighting: focus a node, dim the rest.
        const neighbors: Array<Set<number>> = nodes.map(() => new Set<number>());
        for (const e of edges) {
          neighbors[e.a]?.add(e.b);
          neighbors[e.b]?.add(e.a);
        }
        const activeSet = (focusId: string | null): Set<number> | null => {
          if (!focusId) return null;
          const idx = nodes.findIndex((n) => n.id === focusId);
          if (idx < 0) return null;
          const set = new Set<number>([idx]);
          for (const j of neighbors[idx]) set.add(j);
          return set;
        };

        const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setSize(host.clientWidth, host.clientHeight, false);
        renderer.setClearColor(0x000000, 0);
        host.appendChild(renderer.domElement);
        renderer.domElement.style.display = "block";
        renderer.domElement.style.width = "100%";
        renderer.domElement.style.height = "100%";

        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(52, host.clientWidth / Math.max(1, host.clientHeight), 0.5, 2000);
        camera.position.set(0, 26, 74);

        // --- points -------------------------------------------------------
        const sprite = new THREE.CanvasTexture(makeSpriteCanvas());

        const positions = new Float32Array(nodes.length * 3);
        const colors = new Float32Array(nodes.length * 3);
        const sizes = new Float32Array(nodes.length);
        // Allocated once, not per frame: this runs inside the render loop.
        const baseColor = new THREE.Color();

        // Heat mode maps file weight onto a cold→hot ramp instead of kind colours.
        const COLD = new THREE.Color("#2563eb");
        const HOT = new THREE.Color("#f97316");
        const heatColor = new THREE.Color();
        const applyBuffers = () => {
          const focusId = selectedRef.current ?? hoveredRef.current;
          const active = activeSet(focusId);
          for (let i = 0; i < nodes.length; i++) {
            const n = nodes[i];
            positions[i * 3] = n.x;
            positions[i * 3 + 1] = n.y;
            positions[i * 3 + 2] = n.z;
            const isFocus = n.id === focusId;
            const dimmed = active !== null && !active.has(i);
            if (heatRef.current) {
              const t = Math.max(0, Math.min(1, (n.weight - 1) / 5));
              heatColor.copy(COLD).lerp(HOT, t);
              baseColor.copy(heatColor);
            } else {
              baseColor.set(KIND_COLOR[n.kind].core);
            }
            const boost = isFocus ? 1.15 : dimmed ? 0.25 : 1;
            colors[i * 3] = Math.min(1, baseColor.r * boost);
            colors[i * 3 + 1] = Math.min(1, baseColor.g * boost);
            colors[i * 3 + 2] = Math.min(1, baseColor.b * boost);
            // Obsidian dots are small; only focus and hubs grow noticeably.
            sizes[i] = 1.6 + n.weight * 0.45 * (isFocus ? 2.6 : dimmed ? 0.7 : 1);
          }
        };
        applyBuffers();

        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
        geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
        geometry.setAttribute("size", new THREE.BufferAttribute(sizes, 1));

        const pointsMaterial = new THREE.ShaderMaterial({
          uniforms: { map: { value: sprite } },
          vertexShader: `
            attribute float size;
            varying vec3 vColor;
            void main() {
              vColor = color;
              vec4 mv = modelViewMatrix * vec4(position, 1.0);
              gl_PointSize = size * (190.0 / -mv.z);
              gl_Position = projectionMatrix * mv;
            }`,
          fragmentShader: `
            uniform sampler2D map;
            varying vec3 vColor;
            void main() {
              vec4 tex = texture2D(map, gl_PointCoord);
              if (tex.a < 0.02) discard;
              gl_FragColor = vec4(vColor, tex.a);
            }`,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          vertexColors: true,
        });

        const points = new THREE.Points(geometry, pointsMaterial);
        scene.add(points);

        // --- edges --------------------------------------------------------
        const edgePositions = new Float32Array(edges.length * 6);
        // Per-vertex colour so edges touching the focus stay lit while the rest
        // of the graph fades — the same trick the nodes use.
        const edgeColors = new Float32Array(edges.length * 6);
        const edgeGeometry = new THREE.BufferGeometry();
        edgeGeometry.setAttribute("position", new THREE.BufferAttribute(edgePositions, 3));
        edgeGeometry.setAttribute("color", new THREE.BufferAttribute(edgeColors, 3));
        const edgeMaterial = new THREE.LineBasicMaterial({
          vertexColors: true,
          transparent: true,
          // Faint hairlines, exactly like the reference — the web is there when
          // you look for it and never shouts.
          opacity: 0.2,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const lines = new THREE.LineSegments(edgeGeometry, edgeMaterial);
        scene.add(lines);

        // --- simulation ---------------------------------------------------
        // Three forces, which is enough for a readable graph:
        //   repulsion so nodes do not overlap,
        //   springs so imports sit near what they import,
        //   a weak pull to the origin so it does not drift apart.
        const REPULSION = 150;
        const SPRING = 0.026;
        const SPRING_LENGTH = 9.5;
        const DAMPING = 0.82;
        // Low: the Obsidian layout is airy, not clumped.
        const CENTER_PULL = 0.0021;
        let alpha = 1;
        // Camera auto-fit: measured once the layout has roughly settled, so the
        // web always fills the viewport whatever its natural spread.
        let fitted = false;
        let fitZoom = 74;

        const tick = () => {
          alpha *= 0.9955;
          const a = Math.max(0.02, alpha);

          for (let i = 0; i < nodes.length; i++) {
            const n = nodes[i];
            for (let j = i + 1; j < nodes.length; j++) {
              const m = nodes[j];
              let dx = n.x - m.x;
              let dy = n.y - m.y;
              let dz = n.z - m.z;
              let d2 = dx * dx + dy * dy + dz * dz;
              if (d2 < 0.01) {
                // Deterministic nudge, not random: keeps runs reproducible.
                dx = ((i % 5) - 2) * 0.05;
                dy = ((j % 5) - 2) * 0.05;
                dz = 0.05;
                d2 = 0.01;
              }
              const d = Math.sqrt(d2);
              const f = (REPULSION * a) / (d2 * d);
              const fx = dx * f;
              const fy = dy * f;
              const fz = dz * f;
              n.vx += fx; n.vy += fy; n.vz += fz;
              m.vx -= fx; m.vy -= fy; m.vz -= fz;
            }
            n.vx -= n.x * CENTER_PULL * a;
            n.vy -= n.y * CENTER_PULL * a;
            n.vz -= n.z * CENTER_PULL * a;
          }

          for (const e of edges) {
            const n = nodes[e.a];
            const m = nodes[e.b];
            const dx = m.x - n.x;
            const dy = m.y - n.y;
            const dz = m.z - n.z;
            const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 0.001;
            const f = (d - SPRING_LENGTH) * SPRING * a;
            const fx = (dx / d) * f;
            const fy = (dy / d) * f;
            const fz = (dz / d) * f;
            n.vx += fx; n.vy += fy; n.vz += fz;
            m.vx -= fx; m.vy -= fy; m.vz -= fz;
          }

          for (const n of nodes) {
            n.vx *= DAMPING;
            n.vy *= DAMPING;
            n.vz *= DAMPING;
            n.x += n.vx;
            n.y += n.vy;
            n.z += n.vz;
          }
        };

        const syncBuffers = () => {
          applyBuffers();
          (geometry.getAttribute("position") as any).needsUpdate = true;
          (geometry.getAttribute("color") as any).needsUpdate = true;
          (geometry.getAttribute("size") as any).needsUpdate = true;

          const active = activeSet(selectedRef.current ?? hoveredRef.current);
          for (let i = 0; i < edges.length; i++) {
            const e = edges[i];
            edgePositions[i * 6] = nodes[e.a].x;
            edgePositions[i * 6 + 1] = nodes[e.a].y;
            edgePositions[i * 6 + 2] = nodes[e.a].z;
            edgePositions[i * 6 + 3] = nodes[e.b].x;
            edgePositions[i * 6 + 4] = nodes[e.b].y;
            edgePositions[i * 6 + 5] = nodes[e.b].z;
            // Edges touching the focus stay bright; everything else fades.
            const lit = active !== null && (active.has(e.a) || active.has(e.b));
            // Lit edges go near-white; idle ones are cool grey hairlines.
            const r = lit ? 0.92 : 0.4;
            const g = lit ? 0.94 : 0.43;
            const b = lit ? 1.0 : 0.52;
            edgeColors[i * 6] = r;
            edgeColors[i * 6 + 1] = g;
            edgeColors[i * 6 + 2] = b;
            edgeColors[i * 6 + 3] = r;
            edgeColors[i * 6 + 4] = g;
            edgeColors[i * 6 + 5] = b;
          }
          (edgeGeometry.getAttribute("position") as any).needsUpdate = true;
          (edgeGeometry.getAttribute("color") as any).needsUpdate = true;
        };

        // --- interaction ---------------------------------------------------
        // Screen-space hit testing: project every node, take the nearest within a
        // radius. Cheap for a few hundred nodes and exact at any zoom.
        const projected = new THREE.Vector3();
        const pick = (clientX: number, clientY: number): number => {
          const rect = renderer.domElement.getBoundingClientRect();
          const px = clientX - rect.left;
          const py = clientY - rect.top;
          let best = -1;
          let bestDist = 26;
          for (let i = 0; i < nodes.length; i++) {
            projected.set(nodes[i].x, nodes[i].y, nodes[i].z).project(camera);
            if (projected.z > 1) continue;
            const sx = ((projected.x + 1) / 2) * rect.width;
            const sy = ((1 - projected.y) / 2) * rect.height;
            const d = Math.hypot(sx - px, sy - py);
            if (d < bestDist) {
              bestDist = d;
              best = i;
            }
          }
          return best;
        };

        let dragging = false;
        let moved = false;
        let lastX = 0;
        let lastY = 0;
        let rotX = 0;
        let rotY = 0;
        let zoom = 74;

        const onPointerDown = (e: PointerEvent) => {
          dragging = true;
          moved = false;
          lastX = e.clientX;
          lastY = e.clientY;
          renderer.domElement.setPointerCapture?.(e.pointerId);
        };
        const onPointerMove = (e: PointerEvent) => {
          if (dragging) {
            const dx = e.clientX - lastX;
            const dy = e.clientY - lastY;
            if (Math.abs(dx) + Math.abs(dy) > 2) moved = true;
            rotY += dx * 0.006;
            rotX += dy * 0.006;
            rotX = Math.max(-0.9, Math.min(0.9, rotX));
            lastX = e.clientX;
            lastY = e.clientY;
            return;
          }
          const hit = pick(e.clientX, e.clientY);
          const id = hit >= 0 ? nodes[hit].id : null;
          if (id !== hoveredRef.current) setHovered(id);
          renderer.domElement.style.cursor = id ? "pointer" : "grab";
          if (hit >= 0) {
            const rect = renderer.domElement.getBoundingClientRect();
            const n = nodes[hit];
            setHoverInfo((prev) =>
              prev?.id === n.id
                ? prev
                : { id: n.id, x: e.clientX - rect.left, y: e.clientY - rect.top, path: n.path, fanIn: n.fanIn, fanOut: n.fanOut }
            );
          } else if (hoverInfoRef.current) {
            setHoverInfo(null);
          }
        };
        const onPointerUp = (e: PointerEvent) => {
          dragging = false;
          renderer.domElement.releasePointerCapture?.(e.pointerId);
          if (moved) return;
          const hit = pick(e.clientX, e.clientY);
          if (hit >= 0) {
            setSelected(nodes[hit].id);
          } else {
            setSelected(null);
          }
        };
        const onWheel = (e: WheelEvent) => {
          e.preventDefault();
          zoom = Math.max(18, Math.min(220, zoom + e.deltaY * 0.06));
        };
        const onDoubleClick = (e: MouseEvent) => {
          const hit = pick(e.clientX, e.clientY);
          if (hit >= 0) openFile(nodes[hit].path);
        };

        renderer.domElement.addEventListener("pointerdown", onPointerDown);
        renderer.domElement.addEventListener("pointermove", onPointerMove);
        renderer.domElement.addEventListener("pointerup", onPointerUp);
        renderer.domElement.addEventListener("pointerleave", () => {
          setHovered(null);
          setHoverInfo(null);
        });
        renderer.domElement.addEventListener("wheel", onWheel, { passive: false });
        renderer.domElement.addEventListener("dblclick", onDoubleClick);

        // --- label layout --------------------------------------------------
        // Written straight to React state on a slower cadence than the render
        // loop; 60 Hz state updates would cost more than the render itself.
        let labelTick = 0;
        const updateLabels = () => {
          const rect = renderer.domElement.getBoundingClientRect();
          const next: Array<{ id: string; x: number; y: number; label: string; kind: NodeKind; visible: boolean }> = [];
          // The Obsidian look labels EVERY node it has room for. Cap keeps the
          // frame cheap; beyond the cap only focused nodes earn labels.
          const focus = new Set<string>();
          if (selectedRef.current) focus.add(selectedRef.current);
          if (hoveredRef.current) focus.add(hoveredRef.current);

          const ranked = [...nodes].sort((a, b) => b.weight - a.weight).slice(0, 220);
          for (const n of ranked) focus.add(n.id);

          for (const n of nodes) {
            if (!focus.has(n.id)) continue;
            projected.set(n.x, n.y, n.z).project(camera);
            if (projected.z > 1) continue;
            next.push({
              id: n.id,
              x: ((projected.x + 1) / 2) * rect.width,
              y: ((1 - projected.y) / 2) * rect.height,
              label: n.label,
              kind: n.kind,
              visible: true,
            });
          }
          setLabels(next);
        };

        let raf = 0;
        const loop = () => {
          raf = requestAnimationFrame(loop);
          if (!pausedRef.current && alpha > 0.03) tick();
          syncBuffers();

          // Auto-fit once the layout has roughly settled.
          if (!fitted && alpha < 0.5) {
            fitted = true;
            let r2 = 0;
            for (const n of nodes) r2 = Math.max(r2, n.x * n.x + n.y * n.y + n.z * n.z);
            fitZoom = Math.min(220, Math.max(34, Math.sqrt(r2) * 2.7));
            zoom = fitZoom;
          }
          // The slow Obsidian-style drift, paused while the user is dragging.
          if (!dragging) rotY += 0.0006;

          // Orbit around the graph centre.
          // Near-flat view like the reference: a gentle tilt, not a steep orbit.
          camera.position.set(
            Math.sin(rotY) * zoom,
            Math.sin(rotX) * zoom * 0.3 + 3,
            Math.cos(rotY) * zoom
          );
          camera.lookAt(0, 0, 0);
          renderer.render(scene, camera);

          if (++labelTick % 3 === 0) updateLabels();
        };
        loop();

        const onResize = () => {
          if (!host.clientWidth || !host.clientHeight) return;
          renderer.setSize(host.clientWidth, host.clientHeight, false);
          camera.aspect = host.clientWidth / host.clientHeight;
          camera.updateProjectionMatrix();
        };
        const observer = new ResizeObserver(onResize);
        observer.observe(host);

        // --- export --------------------------------------------------------
        // SVG is generated from the simulation's own coordinates, so the vector
        // export is real geometry rather than a traced bitmap.
        const toSvg = (): string => {
          const pad = 30;
          const xs = nodes.map((n) => n.x);
          const zs = nodes.map((n) => n.z);
          const minX = Math.min(...xs) - pad;
          const maxX = Math.max(...xs) + pad;
          const minZ = Math.min(...zs) - pad;
          const maxZ = Math.max(...zs) + pad;
          const w = Math.max(200, maxX - minX);
          const h = Math.max(200, maxZ - minZ);

          // Project onto X/Z: the plan view, which is the one that reads as an
          // architecture.
          const px = (n: GraphNode) => n.x - minX;
          const py = (n: GraphNode) => n.z - minZ;

          const lines = edges
            .map((e) => `<line x1="${px(nodes[e.a]).toFixed(1)}" y1="${py(nodes[e.a]).toFixed(1)}" x2="${px(nodes[e.b]).toFixed(1)}" y2="${py(nodes[e.b]).toFixed(1)}" />`)
            .join("\n    ");

          const circles = nodes
            .map((n) => {
              const r = 2 + n.weight * 1.5;
              return `<g><circle cx="${px(n).toFixed(1)}" cy="${py(n).toFixed(1)}" r="${r.toFixed(1)}" fill="${KIND_COLOR[n.kind].core}" />${
                n.weight >= 3
                  ? `<text x="${(px(n) + r + 3).toFixed(1)}" y="${(py(n) + 3).toFixed(1)}">${escapeXml(n.label)}</text>`
                  : ""
              }</g>`;
            })
            .join("\n    ");

          return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w.toFixed(0)} ${h.toFixed(0)}" width="${w.toFixed(0)}" height="${h.toFixed(0)}">
  <style>
    line { stroke: #4b5563; stroke-opacity: 0.35; stroke-width: 0.6; }
    text { fill: #a1a1aa; font: 8px ui-sans-serif, system-ui, sans-serif; }
  </style>
  <rect width="100%" height="100%" fill="#0a0a0b" />
  <g>
    ${lines}
  </g>
  <g>
    ${circles}
  </g>
</svg>`;
        };

        const toPng = async (): Promise<Blob | null> => {
          // One render with the current camera, then read the buffer back.
          renderer.render(scene, camera);
          const dataUrl = renderer.domElement.toDataURL("image/png");
          const res = await fetch(dataUrl);
          return res.blob();
        };

        api.current = {
          reset: () => {
            alpha = 1;
            rotX = 0;
            rotY = 0;
            fitted = false;
            zoom = fitZoom;
            nodes.forEach((n, i) => {
              const t = i * 0.7;
              const r = 14 * Math.sqrt(i + 1);
              n.x = r * Math.cos(t);
              n.y = ((i % 7) - 3) * 2.4;
              n.z = r * Math.sin(t);
              n.vx = n.vy = n.vz = 0;
            });
          },
          toSvg,
          toPng,
        };

        setStatus("ready");

        cleanup = () => {
          cancelAnimationFrame(raf);
          observer.disconnect();
          renderer.domElement.removeEventListener("pointerdown", onPointerDown);
          renderer.domElement.removeEventListener("pointermove", onPointerMove);
          renderer.domElement.removeEventListener("pointerup", onPointerUp);
          renderer.domElement.removeEventListener("wheel", onWheel);
          renderer.domElement.removeEventListener("dblclick", onDoubleClick);
          geometry.dispose();
          edgeGeometry.dispose();
          pointsMaterial.dispose();
          edgeMaterial.dispose();
          sprite.dispose();
          renderer.dispose();
          if (renderer.domElement.parentElement === host) host.removeChild(renderer.domElement);
          api.current = null;
        };
      } catch (e) {
        if (disposed) return;
        setStatus("error");
        setError(e instanceof Error ? e.message : String(e));
      }
    })();

    return () => {
      disposed = true;
      cleanup?.();
    };
    // Rebuilding on graph identity is correct: a different analysis is a
    // different graph.
  }, [graph, openFile]);

  const selectedNode = useMemo(
    () => graph.nodes.find((n) => n.id === selected) ?? null,
    [graph.nodes, selected]
  );

  const doExport = async (kind: "svg" | "png") => {
    if (!api.current) return;
    if (kind === "svg") {
      download(`${slug(analysis.name)}-architecture.svg`, new Blob([api.current.toSvg()], { type: "image/svg+xml" }));
      return;
    }
    const blob = await api.current.toPng();
    if (blob) download(`${slug(analysis.name)}-architecture.png`, blob);
  };

  if (status === "empty") {
    return (
      <div className={cn("flex flex-col items-center justify-center rounded-2xl border border-line-200 bg-surface-100 p-12 text-center", className)}>
        <Boxes size={26} className="text-faint" />
        <div className="mt-3 text-[14px] font-medium text-heading">No module graph for this project</div>
        <p className="mt-1.5 max-w-sm text-[12.5px] leading-relaxed text-muted">
          Import relationships were not found  -" this happens with minified bundles and compiled
          binaries, where imports are not recoverable from the source.
        </p>
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className={cn("rounded-2xl border border-red-500/25 bg-red-500/[0.06] p-8 text-center", className)}>
        <div className="text-[14px] font-medium text-red-700 dark:text-red-300">The 3D map could not start</div>
        <p className="mx-auto mt-1.5 max-w-md text-[12.5px] leading-relaxed text-red-700 dark:text-red-300/80 dark:text-red-300/80">{error}</p>
      </div>
    );
  }

  // The map is a "screen": its additive glow shader washes out on a light
  // background, so the canvas keeps a dark stage in both themes.
  return (
    <div className={cn("relative overflow-hidden rounded-2xl border border-line-200 bg-[#0a0a0e]", className)}>
      {/* Canvas host */}
      <div ref={containerRef} className="relative h-[520px] w-full sm:h-[600px]">
        <div ref={canvasHostRef} className="absolute inset-0" />
        {/* Vignette: focuses the web and keeps the stage from reading as flat black. */}
        <div
          className="pointer-events-none absolute inset-0"
          style={{ background: "radial-gradient(ellipse 75% 65% at 50% 45%, transparent 55%, rgba(0,0,0,0.55) 100%)" }}
        />

        {/* Labels sit above the canvas, positioned from projected coordinates. */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          {labels.map((l) => {
            const isFocus = l.id === selected || l.id === hovered;
            return (
              <span
                key={l.id}
                style={{ transform: `translate(${l.x}px, ${l.y}px)` }}
                className={cn(
                  "absolute left-0 top-0 -translate-y-1/2 whitespace-nowrap px-1 text-[10.5px] leading-none transition-opacity",
                  isFocus ? "font-semibold text-accent-hi" : "text-muted/80"
                )}
              >
                {l.label}
              </span>
            );
          })}
        </div>

        {status === "loading" && (
          <div className="absolute inset-0 flex items-center justify-center gap-2 text-[13px] text-muted">
            <Loader2 size={15} className="animate-spin" />
            Building the 3D map - 
          </div>
        )}

        {/* Hover tooltip — fan-in/out is the same signal the ranker uses. */}
        {hoverInfo && status === "ready" && (
          <div
            className="pointer-events-none absolute z-10 max-w-[320px] rounded-lg border border-line-300 bg-ink-900/95 px-3 py-2 shadow-card backdrop-blur"
            style={{ left: Math.min(hoverInfo.x + 14, (containerRef.current?.clientWidth ?? 400) - 330), top: hoverInfo.y + 14 }}
          >
            <div className="truncate font-mono text-[11.5px] text-heading">{hoverInfo.path}</div>
            <div className="mt-1 flex gap-3 text-[10.5px] text-muted">
              <span>
                <span className="text-accent-hi">{hoverInfo.fanIn}</span> importers
              </span>
              <span>
                imports <span className="text-accent-hi">{hoverInfo.fanOut}</span>
              </span>
            </div>
          </div>
        )}

        {/* Controls */}
        <div className="absolute left-3 top-3 flex flex-wrap items-center gap-2">
          <button
            onClick={() => setHeat((v) => !v)}
            title="Colour nodes by file weight instead of type"
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11.5px] backdrop-blur transition",
              heat
                ? "border-gold-500/50 bg-gold-500/15 text-accent-hi"
                : "border-line-300 bg-ink-900/80 text-heading hover:border-gold-500/40 hover:text-accent-hi"
            )}
          >
            <Flame size={12} />
            Heat
          </button>
          <button
            onClick={() => api.current?.reset()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line-300 bg-ink-900/80 px-2.5 py-1.5 text-[11.5px] text-heading backdrop-blur transition hover:border-gold-500/40 hover:text-accent-hi"
          >
            <RotateCcw size={12} />
            Reset view
          </button>
          <button
            onClick={() => setPaused((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line-300 bg-ink-900/80 px-2.5 py-1.5 text-[11.5px] text-heading backdrop-blur transition hover:border-gold-500/40 hover:text-accent-hi"
          >
            {paused ? <Play size={12} /> : <Pause size={12} />}
            {paused ? "Resume" : "Freeze"}
          </button>
          <button
            onClick={() => void doExport("svg")}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line-300 bg-ink-900/80 px-2.5 py-1.5 text-[11.5px] text-heading backdrop-blur transition hover:border-gold-500/40 hover:text-accent-hi"
          >
            <Download size={12} />
            SVG
          </button>
          <button
            onClick={() => void doExport("png")}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line-300 bg-ink-900/80 px-2.5 py-1.5 text-[11.5px] text-heading backdrop-blur transition hover:border-gold-500/40 hover:text-accent-hi"
          >
            <Download size={12} />
            PNG
          </button>
        </div>

        {/* Legend */}
        <div className="absolute bottom-3 left-3 flex flex-wrap gap-x-4 gap-y-1.5 rounded-lg border border-line-300 bg-ink-900/80 px-3 py-2 backdrop-blur">
          {LEGEND.map((l) => (
            <span key={l.kind} className="inline-flex items-center gap-1.5 text-[10.5px] text-muted">
              <span
                className="h-2 w-2 rounded-full"
                style={{ background: KIND_COLOR[l.kind].core, boxShadow: `0 0 6px ${KIND_COLOR[l.kind].glow}` }}
              />
              {l.label}
            </span>
          ))}
        </div>

        <div className="absolute bottom-3 right-3 rounded-lg border border-line-300 bg-ink-900/80 px-3 py-2 text-[10.5px] text-muted backdrop-blur">
          Drag to orbit | scroll to zoom | hover to light up connections | double-click to open the file
        </div>
      </div>

      {/* Selection panel */}
      {selectedNode && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line-200 bg-surface-100 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{
                background: KIND_COLOR[selectedNode.kind].core,
                boxShadow: `0 0 8px ${KIND_COLOR[selectedNode.kind].glow}`,
              }}
            />
            <div className="min-w-0">
              <div className="truncate font-mono text-[12.5px] text-heading">{selectedNode.path}</div>
              <div className="text-[11px] text-muted">
                {LEGEND.find((l) => l.kind === selectedNode.kind)?.label ?? "File"} · {selectedNode.fanIn} importer{selectedNode.fanIn === 1 ? "" : "s"} · imports {selectedNode.fanOut}
              </div>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {ghRepo && (
              <a
                href={`https://github.com/${ghRepo.repo}/blob/${ghRepo.branch}/${selectedNode.path}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-line-300 bg-surface-200 px-3 py-1.5 text-[12.5px] font-medium text-heading transition hover:border-gold-500/40 hover:text-accent-hi"
              >
                <ExternalLink size={13} />
                GitHub
              </a>
            )}
            <button
              onClick={() => openFile(selectedNode.path)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-gold-500/35 bg-gold-500/10 px-3 py-1.5 text-[12.5px] font-medium text-accent-hi transition hover:bg-gold-500/20"
            >
              <FileCode2 size={13} />
              Open the code
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function slug(name: string): string {
  return name.replace(/[^\w.-]+/g, "_").slice(0, 60);
}

function download(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function escapeXml(s: string): string {
  return s.replace(/[<>&'"]/g, (c) =>
    c === "<" ? "&lt;" : c === ">" ? "&gt;" : c === "&" ? "&amp;" : c === "'" ? "&apos;" : "&quot;"
  );
}

// No standalone legend hint component here: the legend is rendered inline in the
// map's own overlay. Kept as a module so nothing else grows a second copy.
