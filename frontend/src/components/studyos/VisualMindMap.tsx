"use client";

import { useMemo, useState } from "react";
import { Code2, Maximize2, X } from "lucide-react";

interface ParsedNode {
  id: string;
  label: string;
}

interface ParsedEdge {
  from: string;
  to: string;
  label?: string;
}

interface LayoutNode extends ParsedNode {
  level: number;
  x: number;
  y: number;
  width: number;
  height: number;
  lines: string[];
}

function cleanLabel(raw: string): string {
  return raw
    .trim()
    .replace(/^["'`]+|["'`]+$/g, "")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/\\n/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractNodeToken(token: string): { id: string; label?: string } | null {
  const s = token.trim().replace(/;$/, "").trim();
  if (!s) return null;

  // Match id followed by Mermaid shape brackets:
  // A["Label"], A[Label], A("Label"), A((Label)), A{Label}, A{{Label}}, A(["Label"])
  const shapeMatch = s.match(
    /^([A-Za-z0-9_-]+)\s*(?:\(\[([\s\S]*?)\]\)|\(\(([\s\S]*?)\)\)|\{\{([\s\S]*?)\}\}|\[\[([\s\S]*?)\]\]|\[([\s\S]*?)\]|\(([\s\S]*?)\)|\{([\s\S]*?)\})$/
  );
  if (shapeMatch) {
    const id = shapeMatch[1];
    const inner = shapeMatch.slice(2).find((g) => g !== undefined) ?? id;
    const label = cleanLabel(inner);
    return { id, label: label || id };
  }

  // Plain ID like A, B1, node_2
  const plainMatch = s.match(/^([A-Za-z0-9_-]+)$/);
  if (plainMatch) {
    return { id: plainMatch[1] };
  }

  return null;
}

function parseMermaidDiagram(
  source: string,
  fallbackTitle: string,
  fallbackPoints: string[]
): { nodes: ParsedNode[]; edges: ParsedEdge[] } {
  const raw = (source || "").replace(/```[a-zA-Z]*\n?/g, "").replace(/```/g, "").trim();
  const lines = raw.split(/\r?\n/);

  const nodeMap = new Map<string, string>();
  const edges: ParsedEdge[] = [];
  const edgeSet = new Set<string>();

  const registerNode = (id: string, label?: string) => {
    const existing = nodeMap.get(id);
    if (!existing || (label && existing === id && label !== id)) {
      nodeMap.set(id, label || existing || id);
    } else if (label && label.length > existing.length) {
      nodeMap.set(id, label);
    }
  };

  const addEdge = (from: string, to: string, label?: string) => {
    if (!from || !to || from === to) return;
    const key = `${from}->${to}`;
    if (edgeSet.has(key)) return;
    edgeSet.add(key);
    edges.push({ from, to, label: label ? cleanLabel(label) : undefined });
  };

  const firstNonEmpty = lines.find((l) => l.trim().length > 0)?.trim().toLowerCase() ?? "";

  // Case 1: Mermaid mindmap (indent-based hierarchy)
  if (firstNonEmpty.startsWith("mindmap")) {
    const stack: Array<{ indent: number; id: string }> = [];
    let counter = 0;

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.toLowerCase().startsWith("mindmap") || trimmed.startsWith("%%")) {
        continue;
      }
      const indent = line.search(/\S/);
      const stripped = cleanLabel(
        trimmed
          .replace(/^root\s*/i, "")
          .replace(/^\(\((.*)\)\)$/, "$1")
          .replace(/^\(\[(.*)\]\)$/, "$1")
          .replace(/^\{\{(.*)\}\}$/, "$1")
          .replace(/^\[(.*)\]$/, "$1")
          .replace(/^\((.*)\)$/, "$1")
          .replace(/^\{(.*)\}$/, "$1")
      );
      if (!stripped) continue;

      const id = `M${counter++}`;
      registerNode(id, stripped);

      while (stack.length > 0 && stack[stack.length - 1].indent >= indent) {
        stack.pop();
      }
      if (stack.length > 0) {
        addEdge(stack[stack.length - 1].id, id);
      }
      stack.push({ indent, id });
    }
  } else {
    // Case 2: Flowchart / Graph syntax
    // Split on semicolons that are outside quotes
    const statements: string[] = [];
    for (const line of lines) {
      const trimmed = line.trim();
      if (
        !trimmed ||
        trimmed.startsWith("%%") ||
        /^(flowchart|graph|direction|subgraph|end|style|classDef|class|linkStyle|click)\b/i.test(trimmed)
      ) {
        continue;
      }
      statements.push(trimmed);
    }

    // Arrow regex capturing optional edge labels:
    // -->|label|, -.->|label|, ==>|label|, -- label -->, -->, ---, -.->, ==>
    const arrowRegex =
      /\s*(?:-->\|([^|]+)\||-\.->\|([^|]+)\||==>\|([^|]+)\||--\s+([^->]+?)\s+-->|-->|-\.->|==>|---)\s*/g;

    for (const stmt of statements) {
      arrowRegex.lastIndex = 0;
      const parts: string[] = [];
      const labels: Array<string | undefined> = [];
      let lastIndex = 0;
      let match: RegExpExecArray | null;

      while ((match = arrowRegex.exec(stmt)) !== null) {
        parts.push(stmt.slice(lastIndex, match.index));
        labels.push(match[1] || match[2] || match[3] || match[4]);
        lastIndex = arrowRegex.lastIndex;
      }
      parts.push(stmt.slice(lastIndex));

      if (parts.length >= 2) {
        const chainNodes: string[] = [];
        for (const p of parts) {
          // Support A & B --> C by taking first token cleanly or splitting on &
          const subTokens = p
            .split(/\s*&\s*/)
            .map((s) => extractNodeToken(s))
            .filter((x): x is { id: string; label?: string } => x !== null);
          if (subTokens.length > 0) {
            subTokens.forEach((tok) => registerNode(tok.id, tok.label));
            chainNodes.push(subTokens.map((t) => t.id).join("|"));
          }
        }
        for (let i = 0; i < chainNodes.length - 1; i++) {
          const fromIds = chainNodes[i].split("|");
          const toIds = chainNodes[i + 1].split("|");
          for (const f of fromIds) {
            for (const t of toIds) {
              addEdge(f, t, labels[i]);
            }
          }
        }
      } else {
        const solo = extractNodeToken(stmt);
        if (solo) {
          registerNode(solo.id, solo.label);
        }
      }
    }
  }

  // Fallback to structured mindmap from conceptTitle + keyPoints if parsed graph is empty
  if (nodeMap.size < 2) {
    nodeMap.clear();
    edges.length = 0;
    const rootLabel = fallbackTitle || "Khái niệm trọng tâm";
    nodeMap.set("ROOT", rootLabel);
    const pts =
      fallbackPoints && fallbackPoints.length > 0
        ? fallbackPoints.slice(0, 5)
        : ["Bản chất & định nghĩa", "Công thức / Quy trình", "Ứng dụng giải bài thi"];
    pts.forEach((pt, idx) => {
      const id = `KP_${idx}`;
      nodeMap.set(id, pt.length > 72 ? `${pt.slice(0, 69)}...` : pt);
      edges.push({ from: "ROOT", to: id });
    });
  }

  return {
    nodes: Array.from(nodeMap.entries()).map(([id, label]) => ({ id, label })),
    edges,
  };
}

function wrapText(text: string, maxCharsPerLine: number, maxLines: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";

  for (const w of words) {
    const candidate = current ? `${current} ${w}` : w;
    if (candidate.length <= maxCharsPerLine) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = w.length > maxCharsPerLine ? `${w.slice(0, maxCharsPerLine - 1)}…` : w;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  if (lines.length === 0) return [text.slice(0, maxCharsPerLine)];

  // Indicate truncation if words remain
  const joined = lines.join(" ");
  if (joined.length + 3 < text.length && !lines[lines.length - 1].endsWith("…")) {
    const last = lines[lines.length - 1];
    lines[lines.length - 1] =
      last.length > maxCharsPerLine - 1 ? `${last.slice(0, maxCharsPerLine - 2)}…` : `${last}…`;
  }
  return lines;
}

function computeLayeredLayout(nodes: ParsedNode[], edges: ParsedEdge[]) {
  const inDegree = new Map<string, number>();
  const children = new Map<string, string[]>();
  nodes.forEach((n) => {
    inDegree.set(n.id, 0);
    children.set(n.id, []);
  });
  edges.forEach((e) => {
    if (children.has(e.from) && inDegree.has(e.to)) {
      children.get(e.from)!.push(e.to);
      inDegree.set(e.to, (inDegree.get(e.to) ?? 0) + 1);
    }
  });

  // BFS layering from roots (inDegree == 0)
  const levels = new Map<string, number>();
  const roots = nodes.filter((n) => (inDegree.get(n.id) ?? 0) === 0);
  const queue: string[] = roots.length > 0 ? roots.map((r) => r.id) : nodes.length > 0 ? [nodes[0].id] : [];
  queue.forEach((id) => levels.set(id, 0));

  while (queue.length > 0) {
    const curr = queue.shift()!;
    const currLvl = levels.get(curr) ?? 0;
    for (const nxt of children.get(curr) ?? []) {
      const existing = levels.get(nxt);
      // Avoid cycles going deeper than total node count
      if (existing === undefined || (existing < currLvl + 1 && currLvl + 1 < nodes.length)) {
        levels.set(nxt, currLvl + 1);
        queue.push(nxt);
      }
    }
  }

  // Assign any disconnected nodes to level 1
  nodes.forEach((n) => {
    if (!levels.has(n.id)) levels.set(n.id, 1);
  });

  const layerBuckets = new Map<number, ParsedNode[]>();
  nodes.forEach((n) => {
    const lvl = levels.get(n.id) ?? 0;
    if (!layerBuckets.has(lvl)) layerBuckets.set(lvl, []);
    layerBuckets.get(lvl)!.push(n);
  });

  const sortedLayers = Array.from(layerBuckets.keys()).sort((a, b) => a - b);
  const nodeWidth = 178;
  const hGap = 24;
  const vGap = 54;
  const padX = 28;
  const padY = 24;

  // Determine canvas width from widest layer
  const maxCols = Math.max(1, ...sortedLayers.map((lvl) => layerBuckets.get(lvl)!.length));
  const totalWidth = Math.max(420, padX * 2 + maxCols * nodeWidth + (maxCols - 1) * hGap);

  const layoutNodes: LayoutNode[] = [];
  let cursorY = padY;

  for (const lvl of sortedLayers) {
    const row = layerBuckets.get(lvl)!;
    const prepared = row.map((n) => {
      const lines = wrapText(n.label, 22, 3);
      const height = Math.max(48, 22 + lines.length * 16);
      return { ...n, lines, height };
    });

    const rowHeight = Math.max(...prepared.map((p) => p.height));
    const rowTotalWidth = prepared.length * nodeWidth + (prepared.length - 1) * hGap;
    const startX = (totalWidth - rowTotalWidth) / 2;

    prepared.forEach((p, idx) => {
      const x = startX + idx * (nodeWidth + hGap);
      const y = cursorY + (rowHeight - p.height) / 2;
      layoutNodes.push({
        id: p.id,
        label: p.label,
        level: lvl,
        x,
        y,
        width: nodeWidth,
        height: p.height,
        lines: p.lines,
      });
    });

    cursorY += rowHeight + vGap;
  }

  const totalHeight = Math.max(200, cursorY - vGap + padY);
  const byId = new Map(layoutNodes.map((n) => [n.id, n]));
  return { layoutNodes, byId, totalWidth, totalHeight };
}

function MindMapCanvas({
  layoutNodes,
  byId,
  edges,
  totalWidth,
  totalHeight,
  uid,
}: {
  layoutNodes: LayoutNode[];
  byId: Map<string, LayoutNode>;
  edges: ParsedEdge[];
  totalWidth: number;
  totalHeight: number;
  uid: string;
}) {
  return (
    <svg
      viewBox={`0 0 ${totalWidth} ${totalHeight}`}
      className="w-full h-auto block select-none"
      role="img"
      aria-label="Sơ đồ tư duy kiến thức"
    >
      <defs>
        <marker
          id={`mm-arrow-${uid}`}
          markerWidth="9"
          markerHeight="9"
          refX="7.5"
          refY="4.5"
          orient="auto"
        >
          <path d="M1,1.5 L8,4.5 L1,7.5 Z" fill="#e6c87a" fillOpacity="0.85" />
        </marker>
        <linearGradient id={`mm-root-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#193b29" />
          <stop offset="100%" stopColor="#10251b" />
        </linearGradient>
        <linearGradient id={`mm-mid-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#10281d" />
          <stop offset="100%" stopColor="#091610" />
        </linearGradient>
        <linearGradient id={`mm-leaf-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#132d22" />
          <stop offset="100%" stopColor="#0b1a14" />
        </linearGradient>
      </defs>

      {/* Subtle dotted grid */}
      <pattern id={`mm-dots-${uid}`} width="20" height="20" patternUnits="userSpaceOnUse">
        <circle cx="2" cy="2" r="0.9" fill="rgba(230,200,122,0.12)" />
      </pattern>
      <rect width={totalWidth} height={totalHeight} fill={`url(#mm-dots-${uid})`} rx="16" />

      {/* Connecting curved edges */}
      {edges.map((e, idx) => {
        const src = byId.get(e.from);
        const tgt = byId.get(e.to);
        if (!src || !tgt) return null;

        const x1 = src.x + src.width / 2;
        const y1 = src.y + src.height;
        const x2 = tgt.x + tgt.width / 2;
        const y2 = tgt.y;

        const sameRow = Math.abs(src.y - tgt.y) < 12;
        let d: string;
        let labelX: number;
        let labelY: number;

        if (sameRow) {
          const sx = src.x < tgt.x ? src.x + src.width : src.x;
          const sy = src.y + src.height / 2;
          const tx = src.x < tgt.x ? tgt.x : tgt.x + tgt.width;
          const ty = tgt.y + tgt.height / 2;
          d = `M ${sx} ${sy} L ${tx} ${ty}`;
          labelX = (sx + tx) / 2;
          labelY = sy - 8;
        } else if (y2 >= y1 - 4) {
          const midY = (y1 + y2) / 2;
          d = `M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2 - 3}`;
          labelX = (x1 + x2) / 2;
          labelY = midY;
        } else {
          // Upward back-edge: curve gently to the side
          const sideX = Math.max(src.x + src.width, tgt.x + tgt.width) + 28;
          d = `M ${src.x + src.width} ${src.y + src.height / 2} C ${sideX} ${src.y}, ${sideX} ${tgt.y}, ${tgt.x + tgt.width} ${tgt.y + tgt.height / 2}`;
          labelX = sideX - 8;
          labelY = (src.y + tgt.y) / 2;
        }

        return (
          <g key={`${e.from}-${e.to}-${idx}`}>
            <path
              d={d}
              fill="none"
              stroke="#e6c87a"
              strokeOpacity="0.55"
              strokeWidth="1.8"
              markerEnd={`url(#mm-arrow-${uid})`}
            />
            {e.label && (
              <g transform={`translate(${labelX}, ${labelY})`}>
                <rect
                  x={-Math.min(62, e.label.length * 3.4 + 10)}
                  y={-9}
                  width={Math.min(124, e.label.length * 6.8 + 20)}
                  height={18}
                  rx={9}
                  fill="#0b1510"
                  stroke="rgba(230,200,122,0.45)"
                  strokeWidth="1"
                />
                <text
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill="#f3dfab"
                  fontSize="9.5"
                  fontWeight="600"
                >
                  {e.label.length > 18 ? `${e.label.slice(0, 17)}…` : e.label}
                </text>
              </g>
            )}
          </g>
        );
      })}

      {/* Visual Node Cards */}
      {layoutNodes.map((node) => {
        const isRoot = node.level === 0;
        const isMid = node.level === 1;
        const fill = isRoot
          ? `url(#mm-root-${uid})`
          : isMid
          ? `url(#mm-mid-${uid})`
          : `url(#mm-leaf-${uid})`;
        const stroke = isRoot
          ? "#e6c87a"
          : isMid
          ? "rgba(52, 211, 153, 0.72)"
          : "rgba(110, 231, 183, 0.45)";

        const lineHeight = 15.5;
        const textBlockHeight = node.lines.length * lineHeight;
        const firstLineY = node.y + (node.height - textBlockHeight) / 2 + lineHeight * 0.76;

        return (
          <g key={node.id}>
            <title>{node.label}</title>
            <rect
              x={node.x}
              y={node.y}
              width={node.width}
              height={node.height}
              rx={13}
              fill={fill}
              stroke={stroke}
              strokeWidth={isRoot ? 2 : 1.4}
            />
            {isRoot && (
              <rect
                x={node.x + 12}
                y={node.y}
                width={node.width - 24}
                height={3}
                rx={1.5}
                fill="#e6c87a"
              />
            )}
            <text
              x={node.x + node.width / 2}
              textAnchor="middle"
              fill={isRoot ? "#fef3c7" : "#ecfdf5"}
              fontSize={isRoot ? "12" : "11.2"}
              fontWeight={isRoot ? "700" : "600"}
            >
              {node.lines.map((ln, idx) => (
                <tspan key={idx} x={node.x + node.width / 2} y={firstLineY + idx * lineHeight}>
                  {ln}
                </tspan>
              ))}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function VisualMindMap({
  mermaidCode,
  conceptTitle,
  keyPoints,
}: {
  mermaidCode: string;
  conceptTitle: string;
  keyPoints: string[];
}) {
  const [showCode, setShowCode] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const parsed = useMemo(
    () => parseMermaidDiagram(mermaidCode, conceptTitle, keyPoints),
    [mermaidCode, conceptTitle, keyPoints]
  );

  const layout = useMemo(
    () => computeLayeredLayout(parsed.nodes, parsed.edges),
    [parsed.nodes, parsed.edges]
  );

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="text-xs font-bold uppercase tracking-wide text-[#e6c87a]">
          2. Sơ đồ tư duy trực quan
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowCode((v) => !v)}
            className="text-[11px] px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-stone-300 border border-white/10 inline-flex items-center gap-1 cursor-pointer transition"
            title="Chuyển giữa sơ đồ trực quan và mã Mermaid"
          >
            <Code2 className="w-3 h-3" />
            {showCode ? "Xem sơ đồ" : "Xem mã"}
          </button>
          <button
            type="button"
            onClick={() => setExpanded(true)}
            className="text-[11px] px-2 py-1 rounded-lg bg-[#e6c87a]/15 hover:bg-[#e6c87a]/25 text-[#f6e3b0] border border-[#e6c87a]/35 inline-flex items-center gap-1 cursor-pointer transition"
            title="Phóng to toàn màn hình"
          >
            <Maximize2 className="w-3 h-3" />
            Phóng to
          </button>
        </div>
      </div>

      {showCode ? (
        <pre className="text-[11px] bg-black/50 text-emerald-300 border border-white/10 p-3 rounded-2xl overflow-x-auto font-mono">
          {mermaidCode}
        </pre>
      ) : (
        <div
          onClick={() => setExpanded(true)}
          className="rounded-2xl bg-[#07110c]/90 border border-emerald-400/25 p-2.5 overflow-x-auto cursor-zoom-in hover:border-[#e6c87a]/50 transition"
          title="Nhấn để phóng to sơ đồ tư duy"
        >
          <MindMapCanvas
            layoutNodes={layout.layoutNodes}
            byId={layout.byId}
            edges={parsed.edges}
            totalWidth={layout.totalWidth}
            totalHeight={layout.totalHeight}
            uid="inline"
          />
        </div>
      )}

      {expanded && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 sm:p-8"
          onClick={() => setExpanded(false)}
        >
          <div
            className="w-full max-w-5xl max-h-[90vh] overflow-y-auto glass-panel rounded-3xl p-6 border border-[#e6c87a]/40 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-3">
              <div>
                <div className="text-[11px] uppercase tracking-wider text-[#e6c87a] font-bold">
                  Sơ đồ tư duy bài giảng
                </div>
                <h3 className="text-lg font-bold text-stone-100">{conceptTitle}</h3>
              </div>
              <button
                type="button"
                onClick={() => setExpanded(false)}
                className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-stone-200 flex items-center justify-center cursor-pointer"
                aria-label="Đóng"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-2xl bg-[#07110c] border border-emerald-400/25 p-4 overflow-x-auto">
              <MindMapCanvas
                layoutNodes={layout.layoutNodes}
                byId={layout.byId}
                edges={parsed.edges}
                totalWidth={layout.totalWidth}
                totalHeight={layout.totalHeight}
                uid="modal"
              />
            </div>

            <div className="flex items-center justify-between text-xs text-stone-400">
              <span>
                {parsed.nodes.length} nút khái niệm · {parsed.edges.length} liên kết logic
              </span>
              <button
                type="button"
                onClick={() => setExpanded(false)}
                className="px-4 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-stone-200 cursor-pointer"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
