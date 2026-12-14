// Structured AI output (Task 4).
//
// The brief requires every format to return the same JSON shape so the UI can
// render reliably instead of scraping prose. This module owns the browser half
// of that contract: it builds the prompt, parses whatever comes back, and
// repairs the common ways models drift.
//
// It is the mirror of `api/_lib/prompts.ts`. Change one, change the other.

import type { ChatMsg, StructuredAnalysis } from "../types";

export const STRUCTURED_SCHEMA_EXAMPLE = `{
  "summary": "2-4 sentence plain-English description of what this project is and does.",
  "architecture": {
    "modules": [
      { "name": "auth", "path": "src/auth", "purpose": "Owns sessions and token refresh.", "depends_on": ["db"] }
    ],
    "data_flow": "A short paragraph tracing the main path through the system."
  },
  "key_files": ["src/index.ts", "src/auth/session.ts"],
  "security": {
    "secrets": ["Hardcoded Stripe key in src/billing.ts:14"],
    "risky_permissions": [],
    "outdated_deps": [],
    "suspicious_calls": []
  },
  "tech_stack": { "languages": ["TypeScript"], "frameworks": ["React"], "libraries": ["zod"] },
  "recommendations": ["Move the Stripe key into an environment variable."]
}`;

export const EMPTY_STRUCTURED: StructuredAnalysis = {
  summary: "",
  architecture: { modules: [], data_flow: "" },
  key_files: [],
  security: { secrets: [], risky_permissions: [], outdated_deps: [], suspicious_calls: [] },
  tech_stack: { languages: [], frameworks: [], libraries: [] },
  recommendations: [],
};

/**
 * Ask for structured output.
 *
 * `formatNote` lets the caller special-case APK/EXE wording without forking
 * the schema — the shape stays identical across formats, which is the point.
 */
export function structuredPrompt(digest: string, formatNote?: string): ChatMsg[] {
  return [
    {
      role: "system",
      content:
        "You are RECON AI, an expert software analyst that explains codebases in plain English. " +
        "Be concrete and honest about uncertainty. Never invent files, dependencies or behaviour that " +
        "are not shown in the context you are given.",
    },
    {
      role: "user",
      content: [
        "Analyse the project context below and reply with a SINGLE JSON object and nothing else.",
        "Do not wrap it in Markdown fences. Do not add commentary before or after it.",
        "",
        "Required shape:",
        STRUCTURED_SCHEMA_EXAMPLE,
        "",
        "Rules:",
        "- Every field must be present. Use an empty array or an empty string when you have nothing to report.",
        "- `key_files` must only contain paths that appear in the context.",
        "- Do not speculate about code you were not shown.",
        ...(formatNote ? ["", formatNote] : []),
        "",
        "PROJECT CONTEXT:",
        digest,
      ].join("\n"),
    },
  ];
}

function strArray(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((x): x is string => typeof x === "string")
    .map((s) => s.trim())
    .filter(Boolean);
}

function cloneEmpty(): StructuredAnalysis {
  return JSON.parse(JSON.stringify(EMPTY_STRUCTURED)) as StructuredAnalysis;
}

/**
 * Coerce a model response into the contract.
 *
 * `degraded` is true whenever we had to repair something — a stripped fence, a
 * brace-hunt through prose, or a fallback to raw text. The UI surfaces that
 * rather than quietly presenting a salvaged answer as a clean one.
 */
export function parseStructured(raw: string): { data: StructuredAnalysis; degraded: boolean } {
  const data = cloneEmpty();
  let text = (raw ?? "").trim();
  let degraded = false;

  const fence = text.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fence) {
    text = fence[1].trim();
    degraded = true;
  }

  let parsed: any = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start !== -1 && end > start) {
      try {
        parsed = JSON.parse(text.slice(start, end + 1));
        degraded = true;
      } catch {
        /* fall through to the prose fallback */
      }
    }
  }

  if (!parsed || typeof parsed !== "object") {
    // Total failure: keep the prose as the summary rather than discarding it.
    data.summary = (raw ?? "").trim().slice(0, 2000);
    return { data, degraded: true };
  }

  if (typeof parsed.summary === "string") data.summary = parsed.summary.trim();
  data.key_files = strArray(parsed.key_files);
  data.recommendations = strArray(parsed.recommendations);

  const arch = parsed.architecture;
  if (arch && typeof arch === "object") {
    if (typeof arch.data_flow === "string") data.architecture.data_flow = arch.data_flow.trim();
    if (Array.isArray(arch.modules)) {
      data.architecture.modules = arch.modules
        .filter((m: any) => m && typeof m === "object" && typeof m.name === "string")
        .map((m: any) => ({
          name: String(m.name).trim(),
          path: typeof m.path === "string" ? m.path.trim() : undefined,
          purpose: typeof m.purpose === "string" ? m.purpose.trim() : "",
          depends_on: strArray(m.depends_on),
        }));
    }
  }

  const sec = parsed.security;
  if (sec && typeof sec === "object") {
    data.security.secrets = strArray(sec.secrets);
    data.security.risky_permissions = strArray(sec.risky_permissions);
    data.security.outdated_deps = strArray(sec.outdated_deps);
    data.security.suspicious_calls = strArray(sec.suspicious_calls);
  }

  const tech = parsed.tech_stack;
  if (tech && typeof tech === "object") {
    data.tech_stack.languages = strArray(tech.languages);
    data.tech_stack.frameworks = strArray(tech.frameworks);
    data.tech_stack.libraries = strArray(tech.libraries);
  }

  if (!data.summary) {
    data.summary = "The model returned a response that could not be interpreted.";
    degraded = true;
  }

  return { data, degraded };
}

/**
 * Render the structured result as Markdown.
 *
 * Existing saved history stores `AiSection.content` as Markdown, and the
 * Markdown renderer is already wired into every panel. Emitting Markdown keeps
 * one rendering path instead of two, so a structured answer and an older
 * prose answer look the same in the UI.
 */
export function structuredToMarkdown(d: StructuredAnalysis): string {
  const out: string[] = [];

  if (d.summary) out.push(d.summary, "");

  if (d.tech_stack.languages.length || d.tech_stack.frameworks.length || d.tech_stack.libraries.length) {
    out.push("## Tech stack", "");
    if (d.tech_stack.languages.length) out.push(`- **Languages:** ${d.tech_stack.languages.join(", ")}`);
    if (d.tech_stack.frameworks.length) out.push(`- **Frameworks:** ${d.tech_stack.frameworks.join(", ")}`);
    if (d.tech_stack.libraries.length) out.push(`- **Libraries:** ${d.tech_stack.libraries.join(", ")}`);
    out.push("");
  }

  if (d.architecture.modules.length) {
    out.push("## Modules", "");
    for (const m of d.architecture.modules) {
      const loc = m.path ? ` \`${m.path}\`` : "";
      const deps = m.depends_on?.length ? ` — depends on ${m.depends_on.join(", ")}` : "";
      out.push(`- **${m.name}**${loc}: ${m.purpose}${deps}`);
    }
    out.push("");
  }

  if (d.architecture.data_flow) {
    out.push("## Data flow", "", d.architecture.data_flow, "");
  }

  if (d.key_files.length) {
    out.push("## Key files", "");
    for (const f of d.key_files) out.push(`- \`${f}\``);
    out.push("");
  }

  const s = d.security;
  const secRows: Array<[string, string[]]> = [
    ["Secrets", s.secrets],
    ["Risky permissions", s.risky_permissions],
    ["Outdated dependencies", s.outdated_deps],
    ["Suspicious calls", s.suspicious_calls],
  ];
  if (secRows.some(([, v]) => v.length)) {
    out.push("## Security", "");
    for (const [label, items] of secRows) {
      if (!items.length) continue;
      out.push(`**${label}**`, "");
      for (const i of items) out.push(`- ${i}`);
      out.push("");
    }
  }

  if (d.recommendations.length) {
    out.push("## Recommendations", "");
    for (const r of d.recommendations) out.push(`- ${r}`);
    out.push("");
  }

  return out.join("\n").trim();
}
