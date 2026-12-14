import { useMemo } from "react";
import { marked } from "marked";
import DOMPurify from "dompurify";
import type { ProjectAnalysis } from "./types";

marked.setOptions({ breaks: true, gfm: true });

/**
 * Markdown renderer.
 *
 * `baseUrl` absolutizes relative images/links BEFORE they hit the DOM. Without
 * it, a repo README that says `![header](header.gif)` makes the browser fetch
 * OUR domain for that path, where the SPA rewrite answers with index.html —
 * a broken image and a lying 200 in the logs.
 */
export function renderMarkdown(md: string, baseUrl?: string): string {
  const raw = marked.parse(md, { async: false }) as string;
  const clean = DOMPurify.sanitize(raw);
  if (!baseUrl) return clean;
  const doc = new DOMParser().parseFromString(clean, "text/html");
  for (const el of doc.querySelectorAll("img[src], a[href]")) {
    const attr = el.tagName === "IMG" ? "src" : "href";
    const v = el.getAttribute(attr) ?? "";
    if (/^(https?:|data:|#|mailto:)/i.test(v)) continue;
    try {
      el.setAttribute(attr, new URL(v, baseUrl).toString());
    } catch {
      /* leave malformed values as-is; DOMPurify already sanitized them */
    }
  }
  return doc.body.innerHTML;
}

export function Markdown({ md, baseUrl, className }: { md: string; baseUrl?: string; className?: string }) {
  const html = useMemo(() => renderMarkdown(md, baseUrl), [md, baseUrl]);
  return <div className={className} dangerouslySetInnerHTML={{ __html: html }} />;
}

/**
 * The raw.githubusercontent base for a GitHub-sourced analysis, or null.
 * Same parsing the 3D map uses for its "Open in GitHub" links.
 */
export function repoRawBase(a: ProjectAnalysis): string | null {
  if (a.kind !== "github") return null;
  const m = /GitHub \((.+)\)/.exec(a.label ?? "");
  const branch = m?.[1] || "main";
  return `https://raw.githubusercontent.com/${a.name}/${branch}/`;
}
