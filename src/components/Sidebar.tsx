import type { ReactNode } from "react";
import {
  AlertTriangle,
  BarChart3,
  Boxes,
  Code2,
  Cpu,
  FileArchive,
  FileText,
  FolderOpen,
  GitCompare,
  LayoutDashboard,
  Network,
  Package,
  ShieldAlert,
  Trash2,
  Workflow,
  X,
} from "lucide-react";
import type { ProjectAnalysis, Tab, TreeNode } from "../lib/types";
import { fmtBytes, fmtCount } from "../lib/store";
import { FileTree } from "./FileTree";
import { cn } from "./ui";

export interface ViewItem {
  id: Tab;
  label: string;
  icon: ReactNode;
}

export const READ_VIEWS: ViewItem[] = [
  { id: "overview", label: "Overview", icon: <LayoutDashboard size={15} /> },
  { id: "architecture", label: "Architecture", icon: <Network size={15} /> },
  { id: "map", label: "3D map", icon: <Boxes size={15} /> },
  { id: "diagram", label: "Diagram", icon: <Workflow size={15} /> },
];

export const CHECK_VIEWS: ViewItem[] = [
  { id: "dependencies", label: "Dependencies", icon: <Package size={15} /> },
  { id: "vulns", label: "Vulnerabilities", icon: <AlertTriangle size={15} /> },
  { id: "security", label: "Security", icon: <ShieldAlert size={15} /> },
  { id: "quality", label: "Quality", icon: <BarChart3 size={15} /> },
  { id: "compare", label: "Compare", icon: <GitCompare size={15} /> },
];

const KIND_ICON: Record<ProjectAnalysis["kind"], ReactNode> = {
  folder: <FolderOpen size={14} />,
  zip: <FileArchive size={14} />,
  github: <Code2 size={14} />,
  apk: <Boxes size={14} />,
  exe: <Cpu size={14} />,
};

export function Sidebar({
  history,
  currentId,
  onSelect,
  onDelete,
  tab,
  setTab,
  highSecurityCount,
  tree,
  selectedFile,
  onSelectFile,
  open,
  onClose,
}: {
  history: ProjectAnalysis[];
  currentId: string | null;
  onSelect: (a: ProjectAnalysis) => void;
  onDelete: (id: string) => void;
  tab: Tab;
  setTab: (t: Tab) => void;
  highSecurityCount: number;
  tree: TreeNode[];
  selectedFile: string | null;
  onSelectFile: (path: string) => void;
  /** Drawer state below 768px (`md`); permanent column from `md` up. */
  open: boolean;
  onClose: () => void;
}) {
  const selectedFileName = selectedFile ? selectedFile.split("/").pop() || selectedFile : null;

  const renderViewBtn = (v: ViewItem) => {
    const active = tab === v.id;
    return (
      <button
        type="button"
        key={v.id}
        onClick={() => {
          setTab(v.id);
          onClose();
        }}
        aria-current={active ? "page" : undefined}
        className={cn(
          "flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] transition-colors",
          active
            ? "bg-accent-soft font-medium text-accent"
            : "text-muted hover:bg-surface-200 hover:text-heading"
        )}
      >
        <span className="shrink-0">{v.icon}</span>
        <span className="min-w-0 flex-1 truncate">{v.label}</span>
        {v.id === "security" && highSecurityCount > 0 && (
          <span
            className="shrink-0 rounded-md px-1.5 py-0.5 text-xs font-medium tabular-nums"
            style={{
              background: "var(--rose-soft)",
              color: "var(--rose-text)",
            }}
          >
            {highSecurityCount}
          </span>
        )}
      </button>
    );
  };

  return (
    <>
      {open && (
        <div
          onClick={onClose}
          className="fixed inset-0 z-30 bg-black/40 md:hidden"
          aria-hidden="true"
        />
      )}

      <aside
        className={cn(
          "flex w-[256px] shrink-0 flex-col border-r border-line-200 bg-card",
          "max-md:fixed max-md:inset-y-0 max-md:left-0 max-md:z-40 max-md:shadow-lift-hover max-md:transition-transform",
          open ? "max-md:translate-x-0" : "max-md:-translate-x-full"
        )}
      >
        {/* Mobile drawer header */}
        <div className="flex items-center justify-between border-b border-line-200 px-4 py-3 md:hidden">
          <span className="text-xs font-medium text-muted">Projects and files</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close navigation"
            className="rounded-lg p-1 text-muted transition-colors hover:bg-surface-200 hover:text-heading"
          >
            <X size={16} />
          </button>
        </div>

        {/* Project switcher */}
        <div className="shrink-0 border-b border-line-200 p-3">
          <div className="mb-2 px-2 text-xs font-medium text-muted">Projects</div>
          {history.length === 0 ? (
            <div className="rounded-lg border border-dashed border-line-200 bg-surface-200 px-3 py-4 text-center">
              <p className="text-[13px] font-medium text-heading">No analyses yet</p>
              <p className="mt-1 text-xs text-muted">Drop a folder or load a repository to start</p>
            </div>
          ) : (
            <div className="max-h-[168px] space-y-1 overflow-y-auto">
              {history.map((p) => {
                const isActive = p.id === currentId;
                return (
                  <div
                    key={p.id}
                    onClick={() => {
                      onSelect(p);
                      onClose();
                    }}
                    className={cn(
                      "group flex cursor-pointer items-center gap-2 rounded-lg px-2 py-2 transition-colors",
                      isActive
                        ? "bg-accent-soft text-accent"
                        : "text-heading hover:bg-surface-200"
                    )}
                  >
                    <span className={cn("shrink-0", isActive ? "text-accent" : "text-muted")}>
                      {KIND_ICON[p.kind]}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div
                        className={cn(
                          "truncate text-[13px] font-medium",
                          isActive ? "text-accent" : "text-heading"
                        )}
                      >
                        {p.name}
                      </div>
                      <div className="mt-0.5 flex items-center gap-2 text-xs text-muted">
                        <span className="tabular-nums">{fmtCount(p.fileCount)} files</span>
                        <span className="h-3 w-px bg-line-200" aria-hidden="true" />
                        <span className="tabular-nums">{fmtBytes(p.totalSize)}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDelete(p.id);
                      }}
                      title="Remove from history"
                      aria-label={`Remove ${p.name} from history`}
                      className="shrink-0 rounded-lg p-1 text-faint opacity-0 transition-opacity hover:bg-[var(--rose-soft)] hover:text-[var(--rose-text)] group-hover:opacity-100 focus-visible:opacity-100"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Views navigation — desktop sidebar; on <768px views sit in the horizontal row above content */}
        {currentId && (
          <nav
            aria-label="Analysis sections"
            className="hidden shrink-0 space-y-4 border-b border-line-200 p-3 md:block"
          >
            <div>
              <div className="mb-1 px-2 text-xs font-medium text-muted">Read</div>
              <div className="space-y-0.5">
                {READ_VIEWS.map(renderViewBtn)}
                {selectedFile && selectedFileName && (
                  <button
                    type="button"
                    onClick={() => setTab("file")}
                    aria-current={tab === "file" ? "page" : undefined}
                    title={selectedFile}
                    className={cn(
                      "flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] transition-colors",
                      tab === "file"
                        ? "bg-accent-soft font-medium text-accent"
                        : "text-muted hover:bg-surface-200 hover:text-heading"
                    )}
                  >
                    <FileText size={15} className="shrink-0" />
                    <span className="min-w-0 flex-1 truncate font-mono text-xs">
                      {selectedFileName}
                    </span>
                  </button>
                )}
              </div>
            </div>

            <div>
              <div className="mb-1 px-2 text-xs font-medium text-muted">Check</div>
              <div className="space-y-0.5">{CHECK_VIEWS.map(renderViewBtn)}</div>
            </div>
          </nav>
        )}

        {/* File tree — independent scroll */}
        {currentId && (
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="shrink-0 px-5 pb-2 pt-3 text-xs font-medium text-muted">Files</div>
            <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
              {tree.length ? (
                <FileTree nodes={tree} selected={selectedFile} onSelect={onSelectFile} />
              ) : (
                <div className="rounded-lg border border-dashed border-line-200 bg-surface-200 px-3 py-4 text-center">
                  <p className="text-xs text-muted">No files in this project</p>
                </div>
              )}
            </div>
          </div>
        )}
      </aside>
    </>
  );
}
