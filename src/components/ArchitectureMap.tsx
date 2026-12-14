// The architecture map.
//
// A real 3D force-directed graph. Nodes are the project's files and modules,
// edges are the import relationships the scanner found, and clicking a node
// opens that file's code.
//
// Colour follows the workbench rule: neutral nodes, accent for entry points,
// warm for hubs, thin grey edges.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Boxes,
  Download,
  ExternalLink,
  FileCode2,
  Flame,
  Loader2,
  Pause,
  Play,
  RotateCcw,
} from "lucide-react";
import type { ModuleGraphNode, ProjectAnalysis } from "../lib/types";
import { useTheme } from "./theme";
import { cn } from "./ui";

const KIND_PALETTE = {
  light: {
    entry: "#2347c5",
    hot: "#b4540c",
    dir: "#6e727d",
    file: "#8d919b",
  },
  dark: {
    entry: "#93a9e3",
    hot: "#d69a6a",
    dir: "#8e929b",
    file: "#6a6e78",
  },
} as const;

const KIND_CSS_VAR = {
  entry: "var(--accent)",
  hot: "var(--warm)",
  dir: "var(--text-muted)",
  file: "var(--text-faint)",
} as const;

type NodeKind = keyof typeof KIND_CSS_VAR;

const KIND_BASE_SIZE: Record<NodeKind, number> = {
  entry: 5.6,
  hot: 7.5,
  dir: 4.3,
  file: 3.8,
};

const LEGEND: Array<{ kind: NodeKind; label: string }> = [
  { kind: "entry", label: "Entry point" },
  { kind: "hot", label: "Hub (3+ importers)" },
  { kind: "dir", label: "Module" },
  { kind: "file", label: "File" },
];

interface GraphNode {
  id: string;
  label: string;
  path: string;
  kind: NodeKind;
  weight: number;
  fanIn: number;
  fanOut: number;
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

function classify(node: ModuleGraphNode, fanIn: number): NodeKind {
  if (node.entry) return "entry";
  if (node.path.endsWith("/") || !/\.[a-z0-9]+$/i.test(node.path)) return "dir";
  if (fanIn >= 3) return "hot";
  return "file";
}

function buildGraph(nodes: ModuleGraphNode[]): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const index = new Map<string, number>();
  const kept: GraphEdge[] = [];

  const usable = nodes
    .filter((n) => typeof n?.path === "string" && n.path)
    .slice(0, 220);

  usable.forEach((n, i) => index.set(n.path, i));

  const out: GraphNode[] = usable.map((n) => {
    const i = index.get(n.path)!;
    const t = i * 0.7;
    const r = 13 * Math.sqrt(i + 1);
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

export function ArchitectureMap({
  analysis,
  onOpenFile,
  className,
}: {
  analysis: ProjectAnalysis;
  onOpenFile: (path: string) => void;
  className?: string;
}) {
  const [theme] = useTheme();
  const isDark = theme === "dark";

  const containerRef = useRef<HTMLDivElement>(null);
  const canvasHostRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "empty" | "error">("loading");
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const [heat, setHeat] = useState(false);
  const [hoverInfo, setHoverInfo] = useState<{
    id: string;
    x: number;
    y: number;
    path: string;
    fanIn: number;
    fanOut: number;
  } | null>(null);
  const [labels, setLabels] = useState<
    Array<{ id: string; x: number; y: number; label: string; kind: NodeKind }>
  >([]);

  const graph = useMemo(() => buildGraph(analysis.moduleGraph ?? []), [analysis.moduleGraph]);

  const ghRepo = useMemo(() => {
    if (analysis.kind !== "github") return null;
    const m = /GitHub \((.+)\)/.exec(analysis.label ?? "");
    return { repo: analysis.name, branch: m?.[1] || "main" };
  }, [analysis.kind, analysis.name, analysis.label]);

  const api = useRef<{
    reset: () => void;
    toSvg: () => string;
    toPng: () => Promise<Blob | null>;
  } | null>(null);
  const isDarkRef = useRef(isDark);
  isDarkRef.current = isDark;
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
        const THREE = await import("three");
        if (disposed) return;

        const host = canvasHostRef.current;
        if (!host) return;

        const nodes = graph.nodes;
        const edges = graph.edges;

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

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const renderer = new THREE.WebGLRenderer({
          antialias: true,
          alpha: true,
          preserveDrawingBuffer: true,
        });
        renderer.setPixelRatio(dpr);
        renderer.setSize(host.clientWidth, host.clientHeight, false);
        renderer.setClearColor(0x000000, 0);
        host.appendChild(renderer.domElement);
        renderer.domElement.style.display = "block";
        renderer.domElement.style.width = "100%";
        renderer.domElement.style.height = "100%";

        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(
          50,
          host.clientWidth / Math.max(1, host.clientHeight),
          0.5,
          2000
        );
        camera.position.set(0, 22, 66);

        // --- thin grey edges ------------------------------------------------
        const edgePositions = new Float32Array(edges.length * 6);
        const edgeColors = new Float32Array(edges.length * 6);
        const edgeGeometry = new THREE.BufferGeometry();
        edgeGeometry.setAttribute("position", new THREE.BufferAttribute(edgePositions, 3));
        edgeGeometry.setAttribute("color", new THREE.BufferAttribute(edgeColors, 3));
        const edgeMaterial = new THREE.LineBasicMaterial({
          vertexColors: true,
          transparent: true,
          opacity: 0.9,
          blending: THREE.NormalBlending,
          depthWrite: false,
        });
        const lines = new THREE.LineSegments(edgeGeometry, edgeMaterial);
        scene.add(lines);

        // --- points ---------------------------------------------------------
        const positions = new Float32Array(nodes.length * 3);
        const colors = new Float32Array(nodes.length * 3);
        const sizes = new Float32Array(nodes.length);
        const alphas = new Float32Array(nodes.length);

        const baseColor = new THREE.Color();
        const COLD_LIGHT = new THREE.Color("#7c818c");
        const HOT_LIGHT = new THREE.Color("#b4540c");
        const COLD_DARK = new THREE.Color("#6a6e78");
        const HOT_DARK = new THREE.Color("#d69a6a");
        const heatColor = new THREE.Color();

        const edgeIdleLight = new THREE.Color("#9a968c");
        const edgeLitLight = new THREE.Color("#2347c5");
        const edgeDimLight = new THREE.Color("#dedcd5");

        const edgeIdleDark = new THREE.Color("#6b7180");
        const edgeLitDark = new THREE.Color("#93a9e3");
        const edgeDimDark = new THREE.Color("#292b30");

        const applyBuffers = () => {
          const dark = isDarkRef.current;
          const palette = dark ? KIND_PALETTE.dark : KIND_PALETTE.light;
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
              heatColor.copy(dark ? COLD_DARK : COLD_LIGHT).lerp(dark ? HOT_DARK : HOT_LIGHT, t);
              baseColor.copy(heatColor);
            } else {
              baseColor.set(palette[n.kind]);
            }

            colors[i * 3] = baseColor.r;
            colors[i * 3 + 1] = baseColor.g;
            colors[i * 3 + 2] = baseColor.b;
            alphas[i] = isFocus ? 1.0 : dimmed ? 0.25 : 0.96;

            const baseSize = KIND_BASE_SIZE[n.kind] + n.weight * 0.6;
            sizes[i] = baseSize * (isFocus ? 1.45 : dimmed ? 0.85 : 1.0);
          }
        };
        applyBuffers();

        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
        geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
        geometry.setAttribute("size", new THREE.BufferAttribute(sizes, 1));
        geometry.setAttribute("alphaAttr", new THREE.BufferAttribute(alphas, 1));

        // Clean matte circles with crisp 1px-style border — no neon glow halo.
        const pointsMaterial = new THREE.ShaderMaterial({
          uniforms: {
            uPixelRatio: { value: dpr },
            uIsDark: { value: isDarkRef.current ? 1.0 : 0.0 },
          },
          vertexShader: `
            uniform float uPixelRatio;
            attribute float size;
            attribute float alphaAttr;
            varying vec3 vColor;
            varying float vAlpha;
            void main() {
              vColor = color;
              vAlpha = alphaAttr;
              vec4 mv = modelViewMatrix * vec4(position, 1.0);
              float dist = max(12.0, -mv.z);
              gl_PointSize = clamp(size * uPixelRatio * (360.0 / dist), 10.0 * uPixelRatio, 40.0 * uPixelRatio);
              gl_Position = projectionMatrix * mv;
            }`,
          fragmentShader: `
            uniform float uIsDark;
            varying vec3 vColor;
            varying float vAlpha;
            void main() {
              vec2 p = gl_PointCoord - vec2(0.5);
              float d = length(p);
              if (d > 0.46) discard;
              float body = smoothstep(0.46, 0.40, d);
              float rim = smoothstep(0.45, 0.39, d) * (1.0 - smoothstep(0.37, 0.33, d));
              vec3 rimColor = uIsDark > 0.5 ? vec3(0.12, 0.13, 0.14) : vec3(1.0);
              vec3 col = mix(vColor, rimColor, rim * 0.65);
              gl_FragColor = vec4(clamp(col, 0.0, 1.0), body * vAlpha);
              #include <colorspace_fragment>
            }`,
          transparent: true,
          depthWrite: false,
          blending: THREE.NormalBlending,
          vertexColors: true,
        });

        const points = new THREE.Points(geometry, pointsMaterial);
        scene.add(points);

        // --- simulation -----------------------------------------------------
        const REPULSION = 145;
        const SPRING = 0.028;
        const SPRING_LENGTH = 9.0;
        const DAMPING = 0.82;
        const CENTER_PULL = 0.0024;
        let alpha = 1;
        let fitted = false;
        let fitZoom = 64;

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
              n.vx += fx;
              n.vy += fy;
              n.vz += fz;
              m.vx -= fx;
              m.vy -= fy;
              m.vz -= fz;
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
            n.vx += fx;
            n.vy += fy;
            n.vz += fz;
            m.vx -= fx;
            m.vy -= fy;
            m.vz -= fz;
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
          const dark = isDarkRef.current;
          pointsMaterial.uniforms.uIsDark.value = dark ? 1.0 : 0.0;
          applyBuffers();
          (geometry.getAttribute("position") as any).needsUpdate = true;
          (geometry.getAttribute("color") as any).needsUpdate = true;
          (geometry.getAttribute("size") as any).needsUpdate = true;
          (geometry.getAttribute("alphaAttr") as any).needsUpdate = true;

          const active = activeSet(selectedRef.current ?? hoveredRef.current);
          const idleC = dark ? edgeIdleDark : edgeIdleLight;
          const litC = dark ? edgeLitDark : edgeLitLight;
          const dimC = dark ? edgeDimDark : edgeDimLight;

          for (let i = 0; i < edges.length; i++) {
            const e = edges[i];
            edgePositions[i * 6] = nodes[e.a].x;
            edgePositions[i * 6 + 1] = nodes[e.a].y;
            edgePositions[i * 6 + 2] = nodes[e.a].z;
            edgePositions[i * 6 + 3] = nodes[e.b].x;
            edgePositions[i * 6 + 4] = nodes[e.b].y;
            edgePositions[i * 6 + 5] = nodes[e.b].z;

            const c =
              active === null
                ? idleC
                : active.has(e.a) && active.has(e.b)
                  ? litC
                  : dimC;

            edgeColors[i * 6] = c.r;
            edgeColors[i * 6 + 1] = c.g;
            edgeColors[i * 6 + 2] = c.b;
            edgeColors[i * 6 + 3] = c.r;
            edgeColors[i * 6 + 4] = c.g;
            edgeColors[i * 6 + 5] = c.b;
          }
          (edgeGeometry.getAttribute("position") as any).needsUpdate = true;
          (edgeGeometry.getAttribute("color") as any).needsUpdate = true;
        };

        // --- interaction ----------------------------------------------------
        const projected = new THREE.Vector3();
        const pick = (clientX: number, clientY: number): number => {
          const rect = renderer.domElement.getBoundingClientRect();
          const px = clientX - rect.left;
          const py = clientY - rect.top;
          let best = -1;
          let bestDist = 28;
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
        let rotX = 0.14;
        let rotY = 0;
        let zoom = 64;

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
                : {
                    id: n.id,
                    x: e.clientX - rect.left,
                    y: e.clientY - rect.top,
                    path: n.path,
                    fanIn: n.fanIn,
                    fanOut: n.fanOut,
                  }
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
          zoom = Math.max(16, Math.min(200, zoom + e.deltaY * 0.06));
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

        const kindPriority: Record<NodeKind, number> = {
          entry: 3,
          hot: 2,
          dir: 1,
          file: 0,
        };
        let labelTick = 0;
        const updateLabels = () => {
          const rect = renderer.domElement.getBoundingClientRect();
          if (!rect.width || !rect.height) return;

          const focusId = selectedRef.current;
          const hoverId = hoveredRef.current;

          const ordered = [...nodes].sort((a, b) => {
            const aPin = a.id === hoverId || a.id === focusId ? 1 : 0;
            const bPin = b.id === hoverId || b.id === focusId ? 1 : 0;
            if (aPin !== bPin) return bPin - aPin;
            if (kindPriority[a.kind] !== kindPriority[b.kind]) {
              return kindPriority[b.kind] - kindPriority[a.kind];
            }
            return b.weight - a.weight;
          });

          const next: Array<{ id: string; x: number; y: number; label: string; kind: NodeKind }> = [];
          const placed: Array<{ x: number; y: number }> = [];
          const allowAll = nodes.length <= 20;

          for (const n of ordered) {
            if (next.length >= 48 && n.id !== hoverId && n.id !== focusId) break;
            projected.set(n.x, n.y, n.z).project(camera);
            if (projected.z > 1) continue;
            const x = ((projected.x + 1) / 2) * rect.width;
            const y = ((1 - projected.y) / 2) * rect.height;
            if (x < 8 || x > rect.width - 24 || y < 12 || y > rect.height - 12) continue;

            const pinned = n.id === hoverId || n.id === focusId;
            if (!pinned && !allowAll) {
              const collides = placed.some(
                (p) => Math.abs(p.x - x) < 84 && Math.abs(p.y - y) < 22
              );
              if (collides) continue;
            }
            placed.push({ x, y });
            next.push({ id: n.id, x, y, label: n.label, kind: n.kind });
          }
          setLabels(next);
        };

        let raf = 0;
        const loop = () => {
          raf = requestAnimationFrame(loop);
          if (!pausedRef.current && alpha > 0.03) tick();
          syncBuffers();

          if (!fitted && alpha < 0.52) {
            fitted = true;
            let r2 = 0;
            for (const n of nodes) r2 = Math.max(r2, n.x * n.x + n.y * n.y + n.z * n.z);
            fitZoom = Math.min(180, Math.max(28, Math.sqrt(r2) * 2.25));
            zoom = fitZoom;
          }
          if (!dragging) rotY += 0.0005;

          camera.position.set(
            Math.sin(rotY) * zoom,
            Math.sin(rotX) * zoom * 0.35 + 3,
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

        // --- export ---------------------------------------------------------
        const toSvg = (): string => {
          const dark = isDarkRef.current;
          const palette = dark ? KIND_PALETTE.dark : KIND_PALETTE.light;
          const pad = 34;
          const xs = nodes.map((n) => n.x);
          const zs = nodes.map((n) => n.z);
          const minX = Math.min(...xs) - pad;
          const maxX = Math.max(...xs) + pad;
          const minZ = Math.min(...zs) - pad;
          const maxZ = Math.max(...zs) + pad;
          const w = Math.max(240, maxX - minX);
          const h = Math.max(240, maxZ - minZ);

          const px = (n: GraphNode) => n.x - minX;
          const py = (n: GraphNode) => n.z - minZ;

          const edgeXml = edges
            .map(
              (e) =>
                `<line x1="${px(nodes[e.a]).toFixed(1)}" y1="${py(nodes[e.a]).toFixed(1)}" x2="${px(nodes[e.b]).toFixed(1)}" y2="${py(nodes[e.b]).toFixed(1)}" />`
            )
            .join("\n    ");

          const circles = nodes
            .map((n) => {
              const r = 3 + n.weight * 1.4;
              return `<g><circle cx="${px(n).toFixed(1)}" cy="${py(n).toFixed(1)}" r="${r.toFixed(1)}" fill="${palette[n.kind]}" stroke="${dark ? "#1e2024" : "#ffffff"}" stroke-width="1" />${
                n.kind !== "file" || n.weight >= 2.2 || nodes.length <= 24
                  ? `<text x="${(px(n) + r + 3).toFixed(1)}" y="${(py(n) + 3).toFixed(1)}">${escapeXml(n.label)}</text>`
                  : ""
              }</g>`;
            })
            .join("\n    ");

          return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w.toFixed(0)} ${h.toFixed(0)}" width="${w.toFixed(0)}" height="${h.toFixed(0)}">
  <style>
    line { stroke: ${dark ? "#484c55" : "#b8b5ad"}; stroke-opacity: 0.6; stroke-width: 0.8; }
    text { fill: ${dark ? "#e6e6e3" : "#16181d"}; font: 500 8px ui-sans-serif, system-ui, sans-serif; }
  </style>
  <rect width="100%" height="100%" fill="${dark ? "#1e2024" : "#f8f7f4"}" />
  <g>
    ${edgeXml}
  </g>
  <g>
    ${circles}
  </g>
</svg>`;
        };

        const toPng = async (): Promise<Blob | null> => {
          renderer.setClearColor(isDarkRef.current ? 0x1e2024 : 0xf8f7f4, 1);
          renderer.render(scene, camera);
          const dataUrl = renderer.domElement.toDataURL("image/png");
          renderer.setClearColor(0x000000, 0);
          const res = await fetch(dataUrl);
          return res.blob();
        };

        api.current = {
          reset: () => {
            alpha = 1;
            rotX = 0.14;
            rotY = 0;
            fitted = false;
            zoom = fitZoom;
            nodes.forEach((n, i) => {
              const t = i * 0.7;
              const r = 13 * Math.sqrt(i + 1);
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
  }, [graph, openFile]);

  const selectedNode = useMemo(
    () => graph.nodes.find((n) => n.id === selected) ?? null,
    [graph.nodes, selected]
  );

  const doExport = async (kind: "svg" | "png") => {
    if (!api.current) return;
    if (kind === "svg") {
      download(
        `${slug(analysis.name)}-architecture.svg`,
        new Blob([api.current.toSvg()], { type: "image/svg+xml" })
      );
      return;
    }
    const blob = await api.current.toPng();
    if (blob) download(`${slug(analysis.name)}-architecture.png`, blob);
  };

  if (status === "empty") {
    return (
      <div
        className={cn(
          "flex max-w-[960px] flex-col items-center justify-center rounded-xl border border-line-200 bg-card p-12 text-center",
          className
        )}
      >
        <Boxes size={24} className="text-muted" />
        <div className="mt-3 text-[15px] font-semibold text-heading">No module graph for this project</div>
        <p className="mt-1 max-w-sm text-[13px] leading-relaxed text-muted">
          Import relationships were not found — this happens with minified bundles and compiled
          binaries, where imports are not recoverable from the source.
        </p>
      </div>
    );
  }

  if (status === "error") {
    return (
      <div
        className={cn("max-w-[960px] rounded-xl border p-8 text-center", className)}
        style={{
          borderColor: "var(--rose-border)",
          background: "var(--rose-soft)",
          color: "var(--rose-text)",
        }}
      >
        <div className="text-sm font-semibold">The 3D map could not start</div>
        <p className="mx-auto mt-1 max-w-md text-[13px] leading-relaxed opacity-90">{error}</p>
      </div>
    );
  }

  const ctrlBtn =
    "inline-flex items-center gap-1.5 rounded-lg border border-line-200 bg-card px-2.5 py-1.5 text-xs font-medium text-heading transition-colors hover:border-line-400 hover:bg-surface-200";

  return (
    <div
      className={cn(
        "relative max-w-[1200px] overflow-hidden rounded-xl border border-line-200",
        className
      )}
      style={{ background: "var(--map-bg)" }}
    >
      {/* Canvas host */}
      <div ref={containerRef} className="relative h-[480px] w-full sm:h-[600px]">
        <div ref={canvasHostRef} className="absolute inset-0" />

        {/* Projected labels */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          {labels.map((l) => {
            const isFocus = l.id === selected || l.id === hovered;
            return (
              <span
                key={l.id}
                style={{
                  transform: `translate(${l.x + 11}px, ${l.y}px)`,
                  background: isFocus ? "var(--accent)" : "var(--map-label-bg)",
                  borderColor: isFocus ? "var(--accent)" : "var(--map-label-border)",
                  color: isFocus ? "var(--accent-ink)" : "var(--map-label-text)",
                }}
                className={cn(
                  "absolute left-0 top-0 inline-flex -translate-y-1/2 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2 py-0.5 text-xs leading-tight",
                  isFocus ? "z-10 font-semibold" : "font-normal"
                )}
              >
                {!isFocus && (
                  <span
                    className="h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{ background: KIND_CSS_VAR[l.kind] }}
                  />
                )}
                {l.label}
              </span>
            );
          })}
        </div>

        {status === "loading" && (
          <div className="absolute inset-0 flex items-center justify-center gap-2 text-[13px] font-medium text-muted">
            <Loader2 size={16} className="animate-spin text-accent" />
            Building the 3D map…
          </div>
        )}

        {/* Hover tooltip */}
        {hoverInfo && status === "ready" && (
          <div
            className="pointer-events-none absolute z-20 max-w-[300px] rounded-xl border border-line-200 bg-card px-3 py-2 shadow-lift-hover"
            style={{
              left: Math.max(
                12,
                Math.min(hoverInfo.x + 14, (containerRef.current?.clientWidth ?? 400) - 312)
              ),
              top: Math.max(12, hoverInfo.y + 14),
            }}
          >
            <div className="truncate font-mono text-xs font-medium text-heading">
              {hoverInfo.path}
            </div>
            <div className="mt-1 flex items-center gap-2 text-xs text-muted">
              <span className="tabular-nums">{hoverInfo.fanIn} importers</span>
              <span className="h-3 w-px bg-line-200" aria-hidden="true" />
              <span className="tabular-nums">imports {hoverInfo.fanOut}</span>
            </div>
          </div>
        )}

        {/* Controls */}
        <div className="absolute left-3 top-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setHeat((v) => !v)}
            title="Colour nodes by file weight instead of type"
            style={
              heat
                ? {
                    background: "var(--warm-soft)",
                    borderColor: "var(--warm-border)",
                    color: "var(--warm-text)",
                  }
                : undefined
            }
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors",
              !heat && "border-line-200 bg-card text-heading hover:border-line-400 hover:bg-surface-200"
            )}
          >
            <Flame size={13} />
            Heat
          </button>
          <button type="button" onClick={() => api.current?.reset()} className={ctrlBtn}>
            <RotateCcw size={13} />
            Reset view
          </button>
          <button type="button" onClick={() => setPaused((v) => !v)} className={ctrlBtn}>
            {paused ? <Play size={13} /> : <Pause size={13} />}
            {paused ? "Resume" : "Freeze"}
          </button>
          <button type="button" onClick={() => void doExport("svg")} className={ctrlBtn}>
            <Download size={13} />
            SVG
          </button>
          <button type="button" onClick={() => void doExport("png")} className={ctrlBtn}>
            <Download size={13} />
            PNG
          </button>
        </div>

        {/* Legend */}
        <div className="absolute bottom-3 left-3 flex flex-wrap gap-x-4 gap-y-1 rounded-xl border border-line-200 bg-card px-3 py-2">
          {LEGEND.map((l) => (
            <span
              key={l.kind}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-heading"
            >
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ background: KIND_CSS_VAR[l.kind] }}
              />
              {l.label}
            </span>
          ))}
        </div>

        <div className="absolute bottom-3 right-3 hidden rounded-xl border border-line-200 bg-card px-3 py-2 text-xs text-muted md:block">
          Drag to orbit, scroll to zoom, double-click to open file
        </div>
      </div>

      {/* Selection panel */}
      {selectedNode && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line-200 bg-card px-4 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ background: KIND_CSS_VAR[selectedNode.kind] }}
            />
            <div className="min-w-0">
              <div className="truncate font-mono text-[13px] font-medium text-heading">
                {selectedNode.path}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted">
                <span>{LEGEND.find((l) => l.kind === selectedNode.kind)?.label ?? "File"}</span>
                <span className="h-3 w-px bg-line-200" aria-hidden="true" />
                <span className="tabular-nums">
                  {selectedNode.fanIn} importer{selectedNode.fanIn === 1 ? "" : "s"}
                </span>
                <span className="h-3 w-px bg-line-200" aria-hidden="true" />
                <span className="tabular-nums">imports {selectedNode.fanOut}</span>
              </div>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {ghRepo && (
              <a
                href={`https://github.com/${ghRepo.repo}/blob/${ghRepo.branch}/${selectedNode.path}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-line-200 bg-surface-200 px-3 py-1.5 text-xs font-medium text-heading transition-colors hover:border-line-400"
              >
                <ExternalLink size={13} />
                GitHub
              </a>
            )}
            <button
              type="button"
              onClick={() => openFile(selectedNode.path)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-accent-ink transition-colors hover:bg-accent-hi"
            >
              <FileCode2 size={13} />
              Open file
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
