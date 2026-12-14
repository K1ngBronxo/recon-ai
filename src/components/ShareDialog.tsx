// Shareable report links.
//
// The server side (`api/share.ts`) stores, serves, lists and revokes links. It
// is deliberately explicit about the consequences of sharing, because a share
// link is the one feature here that sends a report off the user's machine. The
// dialog says so before the button is pressed, not after.

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Check, Copy, ExternalLink, Link2, Loader2, Trash2, X } from "lucide-react";
import type { ProjectAnalysis } from "../lib/types";
import { currentAccessToken } from "../lib/supabase";
import { reportJson } from "../lib/recon/export";
import { Btn, cn } from "./ui";

interface ShareLink {
  id: string;
  name: string;
  createdAt: number;
  expiresAt: number;
}

export function ShareDialog({
  open,
  analysis,
  signedIn,
  onClose,
  onSignIn,
}: {
  open: boolean;
  analysis: ProjectAnalysis | null;
  /** Share links are tied to an account, so sign-in is required to create one. */
  signedIn: boolean;
  onClose: () => void;
  onSignIn: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<{ url: string; expiresAt: number } | null>(null);
  const [links, setLinks] = useState<ShareLink[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [loadingList, setLoadingList] = useState(false);

  const authHeaders = useCallback(async () => {
    const token = await currentAccessToken();
    return {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  }, []);

  const loadLinks = useCallback(async () => {
    setLoadingList(true);
    try {
      const res = await fetch("/api/share", {
        method: "POST",
        headers: await authHeaders(),
        body: JSON.stringify({ action: "list" }),
      });
      const json: any = await res.json().catch(() => null);
      if (res.ok && Array.isArray(json?.shares)) setLinks(json.shares);
    } catch {
      /* the list is a convenience; failing to load it is not fatal */
    } finally {
      setLoadingList(false);
    }
  }, [authHeaders]);

  useEffect(() => {
    if (!open || !signedIn) return;
    setCreated(null);
    setNote(null);
    setCopied(false);
    void loadLinks();
  }, [open, signedIn, loadLinks]);

  if (!open) return null;

  const create = async () => {
    if (!analysis) return;
    if (!signedIn) {
      onSignIn();
      return;
    }
    setBusy(true);
    setNote(null);
    try {
      // Reuse the same JSON export the Export menu produces, so a shared report
      // contains exactly what a downloaded one would.
      const report = JSON.parse(reportJson(analysis));
      const res = await fetch("/api/share", {
        method: "POST",
        headers: await authHeaders(),
        body: JSON.stringify({ action: "create", name: analysis.name, report }),
      });
      const json: any = await res.json().catch(() => null);
      if (!res.ok || typeof json?.url !== "string") {
        setNote(json?.message ?? `Could not create the link (HTTP ${res.status}).`);
        return;
      }
      setCreated({ url: json.url, expiresAt: json.expiresAt });
      void loadLinks();
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (id: string) => {
    setNote(null);
    try {
      const res = await fetch("/api/share", {
        method: "POST",
        headers: await authHeaders(),
        body: JSON.stringify({ action: "revoke", id }),
      });
      const json: any = await res.json().catch(() => null);
      if (!res.ok) {
        setNote(json?.message ?? `Could not revoke that link (HTTP ${res.status}).`);
        return;
      }
      setLinks((l) => l.filter((x) => x.id !== id));
      if (created && created.url.endsWith(id)) setCreated(null);
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    }
  };

  const copy = async () => {
    if (!created) return;
    try {
      await navigator.clipboard.writeText(created.url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setNote("Your browser blocked clipboard access. Select the link and copy it manually.");
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink-950/70 p-4 backdrop-blur-sm sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="Share report"
      onClick={onClose}
    >
      <div
        className="my-auto w-full max-w-lg rounded-2xl border border-line-300 bg-ink-850 p-5 shadow-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-line-300 bg-gold-500/10">
              <Link2 size={16} className="text-accent" />
            </div>
            <div>
              <div className="text-[15px] font-semibold text-heading">Share this report</div>
              <div className="truncate text-[12px] text-muted">{analysis?.name ?? "No project"}</div>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1.5 text-muted transition hover:bg-surface-300 hover:text-heading"
          >
            <X size={16} />
          </button>
        </div>

        {!signedIn ? (
          <div className="mt-4 rounded-xl border border-line-300 bg-gold-500/[0.06] p-4">
            <div className="text-[13px] font-semibold text-heading">Sign in to share</div>
            <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted">
              Share links are tied to your account so you can revoke them later. Sign in to create an
              unguessable, read-only link; recipients need no account.
            </p>
            <div className="mt-3">
              <Btn variant="primary" size="sm" onClick={onSignIn}>
                Sign in
              </Btn>
            </div>
          </div>
        ) : (
          <>
            {/* Say what sharing means before it happens. */}
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber-500/25 bg-amber-500/[0.06] px-4 py-3 text-[12px] leading-relaxed text-amber-700 dark:text-amber-300">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" />
              <span>
                The report is stored on our servers so the link works for anyone. It becomes readable by
                whoever holds the URL, so share a project you are comfortable exposing. Links expire after
                30 days and you can revoke one at any time.
              </span>
            </div>

            {!created ? (
              <div className="mt-4">
                <Btn variant="primary" size="md" disabled={busy || !analysis} onClick={create}>
                  {busy ? <Loader2 size={14} className="animate-spin" /> : <Link2 size={14} />}
                  {busy ? "Creating link..." : "Create a share link"}
                </Btn>
              </div>
            ) : (
              <div className="mt-4 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.06] p-4">
                <div className="flex items-center gap-2 text-[13px] font-semibold text-emerald-700 dark:text-emerald-300">
                  <Check size={14} />
                  Link created
                </div>
                <div className="mt-2.5 flex gap-2">
                  <input
                    readOnly
                    value={created.url}
                    onFocus={(e) => e.currentTarget.select()}
                    className="min-w-0 flex-1 rounded-lg border border-line-300 bg-ink-900 px-3 py-2 font-mono text-[11.5px] text-heading outline-none"
                  />
                  <Btn size="sm" icon={copied ? <Check size={13} /> : <Copy size={13} />} onClick={copy}>
                    {copied ? "Copied" : "Copy"}
                  </Btn>
                </div>
                <div className="mt-2 flex items-center justify-between text-[11.5px] text-emerald-700 dark:text-emerald-300/80 dark:text-emerald-300/80">
                  <span>Expires {new Date(created.expiresAt).toLocaleDateString()}</span>
                  <a
                    href={created.url}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="inline-flex items-center gap-1 hover:text-emerald-700 dark:text-emerald-300"
                  >
                    Open
                    <ExternalLink size={10} />
                  </a>
                </div>
              </div>
            )}

            {/* Existing links */}
            <div className="mt-5">
              <div className="flex items-center justify-between">
                <div className="text-[12px] font-semibold uppercase tracking-wider text-muted">
                  Your links ({links.length})
                </div>
                {loadingList && <Loader2 size={12} className="animate-spin text-faint" />}
              </div>
              {links.length === 0 ? (
                <p className="mt-2 text-[12.5px] text-faint">No active share links.</p>
              ) : (
                <ul className="mt-2 space-y-1.5">
                  {links.map((l) => (
                    <li
                      key={l.id}
                      className="flex items-center gap-2 rounded-lg border border-line-200 bg-surface-100 px-3 py-2"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[12.5px] text-heading">{l.name}</div>
                        <div className="text-[11px] text-faint">
                          created {new Date(l.createdAt).toLocaleDateString()} - expires{" "}
                          {new Date(l.expiresAt).toLocaleDateString()}
                        </div>
                      </div>
                      <button
                        onClick={() => void revoke(l.id)}
                        aria-label={`Revoke link for ${l.name}`}
                        className="rounded-lg border border-line-300 p-1.5 text-muted transition hover:border-red-500/40 hover:text-red-300"
                      >
                        <Trash2 size={13} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-2.5 text-[11px] leading-relaxed text-faint">
                Links are held in memory until a durable store is configured, so one may stop resolving
                after the service restarts. Revoke anything you no longer need.
              </p>
            </div>
          </>
        )}

        {note && (
          <p
            className={cn(
              "mt-4 rounded-lg border px-3 py-2.5 text-[12px] leading-relaxed",
              "border-amber-500/25 bg-amber-500/[0.07] text-amber-700 dark:text-amber-300/80 dark:text-amber-300/80"
            )}
          >
            {note}
          </p>
        )}
      </div>
    </div>
  );
}
