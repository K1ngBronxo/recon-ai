import { useState } from "react";
import { ChevronDown, ChevronRight, Folder, FolderOpen } from "lucide-react";
import type { TreeNode } from "../lib/types";
import { fmtBytes } from "../lib/store";
import { cn } from "./ui";

/** Muted language dot colour for source files; neutral for everything else. */
function fileDotColor(name: string): string {
  const lower = name.toLowerCase();
  if (lower === "dockerfile" || lower === "makefile" || lower.startsWith(".env")) {
    return "#9e4b4b";
  }
  const dot = lower.lastIndexOf(".");
  const ext = dot > 0 ? lower.slice(dot + 1) : "";
  switch (ext) {
    case "ts":
    case "tsx":
    case "mts":
    case "cts":
      return "#3b6eb5";
    case "js":
    case "jsx":
    case "mjs":
    case "cjs":
      return "#b08b2e";
    case "py":
      return "#4c7899";
    case "go":
      return "#3e8296";
    case "rs":
      return "#a85d38";
    case "java":
    case "kt":
    case "swift":
      return "#b46a3c";
    case "cs":
    case "dart":
      return "#527a6e";
    case "rb":
      return "#9e4b52";
    case "css":
    case "scss":
    case "less":
    case "html":
    case "htm":
    case "vue":
    case "svelte":
    case "astro":
    case "php":
      return "#756099";
    case "json":
    case "jsonc":
    case "yaml":
    case "yml":
    case "toml":
    case "xml":
      return "#877455";
    case "md":
    case "mdx":
    case "sql":
    case "graphql":
    case "gql":
      return "#5a7a6b";
    case "sh":
    case "bash":
    case "zsh":
    case "ps1":
    case "bat":
      return "#697d5a";
    default:
      return "var(--text-faint)";
  }
}

function Row({
  node,
  depth,
  expanded,
  toggle,
  selected,
  onSelect,
}: {
  node: TreeNode;
  depth: number;
  expanded: Record<string, boolean>;
  toggle: (path: string) => void;
  selected: string | null;
  onSelect: (path: string) => void;
}) {
  const isOpen = !!expanded[node.path];
  const isSelected = selected === node.path;
  const dotColor = node.isDir ? undefined : fileDotColor(node.name);

  return (
    <div>
      <button
        type="button"
        onClick={() => (node.isDir ? toggle(node.path) : onSelect(node.path))}
        className={cn(
          "flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-[13px] transition-colors",
          isSelected
            ? "bg-accent-soft font-medium text-accent"
            : "text-heading hover:bg-surface-200",
          node.isDir && "font-medium"
        )}
        title={node.path}
      >
        {node.isDir ? (
          <>
            <span className="flex w-3.5 shrink-0 items-center justify-center text-muted">
              {isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
            </span>
            {isOpen ? (
              <FolderOpen size={14} className="shrink-0 text-muted" />
            ) : (
              <Folder size={14} className="shrink-0 text-muted" />
            )}
          </>
        ) : (
          <span className="flex w-3.5 shrink-0 items-center justify-center">
            <span
              className="h-2 w-2 rounded-full"
              style={{ background: dotColor }}
              aria-hidden="true"
            />
          </span>
        )}
        <span className="min-w-0 flex-1 truncate">{node.name}</span>
        {!node.isDir && node.size > 0 && (
          <span className="ml-auto shrink-0 text-xs tabular-nums text-faint">
            {fmtBytes(node.size)}
          </span>
        )}
      </button>
      {node.isDir && isOpen && node.children.length > 0 && (
        <div className="ml-3 mt-1 space-y-0.5 border-l border-line-200 pl-2">
          {node.children.map((c) => (
            <Row
              key={c.path}
              node={c}
              depth={depth + 1}
              expanded={expanded}
              toggle={toggle}
              selected={selected}
              onSelect={onSelect}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function FileTree({
  nodes,
  selected,
  onSelect,
}: {
  nodes: TreeNode[];
  selected: string | null;
  onSelect: (path: string) => void;
}) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    const walk = (ns: TreeNode[], d: number) => {
      for (const n of ns) {
        if (n.isDir && d < 2) {
          init[n.path] = true;
          walk(n.children, d + 1);
        }
      }
    };
    walk(nodes, 0);
    return init;
  });

  const toggle = (path: string) =>
    setExpanded((e) => ({ ...e, [path]: !e[path] }));

  return (
    <div className="space-y-0.5">
      {nodes.map((n) => (
        <Row
          key={n.path}
          node={n}
          depth={0}
          expanded={expanded}
          toggle={toggle}
          selected={selected}
          onSelect={onSelect}
        />
      ))}
    </div>
  );
}
