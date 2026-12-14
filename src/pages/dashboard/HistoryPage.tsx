import { Link } from "react-router-dom";
import { Boxes, Cpu, FileArchive, FileText, FolderOpen, Sparkles } from "lucide-react";
import { loadHistory } from "../../lib/store";
import { fmtBytes, fmtCount, fmtTime } from "../../lib/store";
import type { ProjectAnalysis } from "../../lib/types";

const KIND_ICON: Record<ProjectAnalysis["kind"], React.ReactNode> = {
  folder: <FolderOpen size={15} />,
  zip: <FileArchive size={15} />,
  github: <FileText size={15} />,
  apk: <Boxes size={15} />,
  exe: <Cpu size={15} />,
};

export function HistoryPage() {
  const history = loadHistory();

  return (
    <div className="mx-auto max-w-6xl px-5 py-8 sm:px-8">
      <div className="text-[12px] font-semibold uppercase tracking-[0.18em] text-accent">History</div>
      <h1 className="mt-1.5 text-[26px] font-bold tracking-tight text-heading sm:text-[30px]">
        Your analyses
      </h1>
      <p className="mt-1 text-[14px] text-muted">
        Projects you've analyzed with RECON AI, stored on this device.
      </p>

      {history.length === 0 ? (
        <div className="mt-8 flex flex-col items-center rounded-2xl border border-dashed border-line-300 bg-surface-50 px-6 py-20 text-center">
          <FileText size={28} className="text-faint" />
          <div className="mt-4 text-[16px] font-semibold text-heading">Nothing here yet</div>
          <p className="mt-1.5 max-w-sm text-[13.5px] text-muted">
            Import a project in the Main Tool and it will appear in your history.
          </p>
          <Link
            to="/app"
            className="mt-6 inline-flex items-center gap-2 rounded-xl bg-accent text-accent-ink px-5 py-2.5 text-[13.5px] font-semibold text-accent-ink transition hover:bg-accent-hi"
          >
            <Sparkles size={14} />
            Open Main Tool
          </Link>
        </div>
      ) : (
        <div className="mt-8 overflow-hidden rounded-2xl border border-line-200">
          <table className="w-full text-[13.5px]">
            <thead>
              <tr className="border-b border-line-200 bg-surface-100 text-left text-[11px] uppercase tracking-wider text-muted">
                <th className="px-5 py-3.5">Project</th>
                <th className="hidden px-5 py-3.5 sm:table-cell">Languages</th>
                <th className="hidden px-5 py-3.5 md:table-cell">Files</th>
                <th className="hidden px-5 py-3.5 md:table-cell">Size</th>
                <th className="px-5 py-3.5 text-right">Analyzed</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line-200">
              {history.map((p) => (
                <tr key={p.id} className="bg-ink-900/30 transition hover:bg-surface-100">
                  <td className="px-5 py-4">
                    <Link to="/app" className="group flex items-center gap-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line-300 bg-gold-500/10 text-accent">
                        {KIND_ICON[p.kind]}
                      </span>
                      <div className="min-w-0">
                        <div className="truncate font-medium text-heading group-hover:text-accent-hi">{p.name}</div>
                        <div className="text-[11.5px] text-faint">{p.label}</div>
                      </div>
                    </Link>
                  </td>
                  <td className="hidden px-5 py-4 text-muted sm:table-cell">
                    {p.languages.slice(0, 3).map((l) => l.name).join(", ") || "—"}
                  </td>
                  <td className="hidden px-5 py-4 tabular-nums text-muted md:table-cell">{fmtCount(p.fileCount)}</td>
                  <td className="hidden px-5 py-4 tabular-nums text-muted md:table-cell">{fmtBytes(p.totalSize)}</td>
                  <td className="px-5 py-4 text-right tabular-nums text-muted">{fmtTime(p.importedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
