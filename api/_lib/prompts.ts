// Shared structured-output prompt contract.
//
// This file is the *server* mirror of the structured-output contract declared
// in `src/lib/types.ts` (`StructuredAnalysis`). The browser builds prompts in
// `src/lib/recon/ai.ts`; this copy exists so the serverless function can
// validate and repair model output without importing from `src/` (which is
// browser code and must not be pulled into a Node function bundle).
//
// If you change the schema, change all three:
//   1. src/lib/types.ts          (the TypeScript interfaces)
//   2. src/lib/recon/ai.ts       (the browser prompt)
//   3. this file                 (the server prompt + validator)

export const SYSTEM_PROMPT =
  "You are RECON AI, an expert software analyst that explains codebases in plain English. " +
  "Be concrete and honest about uncertainty. Never invent files, dependencies or behaviour that " +
  "are not shown in the context you are given.";

/** The exact JSON shape the model must return. Kept as a literal so the model sees a concrete example. */
export const SCHEMA_EXAMPLE = `{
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

export function structuredInstruction(digest: string): string {
  return [
    "Analyse the project context below and reply with a SINGLE JSON object and nothing else.",
    "Do not wrap it in Markdown fences. Do not add commentary before or after it.",
    "",
    "Required shape:",
    SCHEMA_EXAMPLE,
    "",
    "Rules:",
    "- Every field must be present. Use an empty array or an empty string when you have nothing to report.",
    "- `key_files` must only contain paths that appear in the context.",
    "- Do not speculate about code you were not shown. If the context is too thin for a field, say so briefly in `summary` and leave the field empty.",
    "",
    "PROJECT CONTEXT:",
    digest,
  ].join("\n");
}

/** Turn a free-form question into a prompt that answers from the digest only. */
export function questionInstruction(digest: string, question: string): string {
  return [
    "Answer the question using ONLY the project context below.",
    "If the context does not contain the answer, say so plainly and describe what would be needed to find out.",
    "",
    "When you refer to a file that appears in the context, write its path exactly as given.",
    "",
    "PROJECT CONTEXT:",
    digest,
    "",
    "QUESTION:",
    question,
  ].join("\n");
}

/**
 * The empty shape the model's reply is coerced into.
 *
 * Explicitly typed rather than inferred: `languages: []` infers `never[]`, so
 * assigning a repaired `string[]` back into it is a type error under a strict
 * build. The type is the contract, so it is written out.
 */
interface EmptyStructured {
  summary: string;
  architecture: { modules: unknown[]; data_flow: string };
  key_files: unknown[];
  security: {
    secrets: string[];
    risky_permissions: string[];
    outdated_deps: string[];
    suspicious_calls: string[];
  };
  tech_stack: { languages: string[]; frameworks: string[]; libraries: string[] };
  recommendations: string[];
}

const EMPTY: EmptyStructured = {
  summary: "",
  architecture: { modules: [], data_flow: "" },
  key_files: [],
  security: { secrets: [], risky_permissions: [], outdated_deps: [], suspicious_calls: [] },
  tech_stack: { languages: [], frameworks: [], libraries: [] },
  recommendations: [],
};

function strArray(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return v.filter((x): x is string => typeof x === "string").map((s) => s.trim()).filter(Boolean);
}

/**
 * Coerce whatever the model returned into the contract.
 *
 * Models drift: they wrap JSON in fences, add a trailing sentence, or omit a
 * key. We repair rather than fail, and report whether we had to, so the UI can
 * label a degraded result honestly instead of pretending it was clean.
 */
export function coerceStructured(raw: string): { data: typeof EMPTY; degraded: boolean } {
  const data = JSON.parse(JSON.stringify(EMPTY)) as typeof EMPTY;
  let text = (raw ?? "").trim();
  let degraded = false;

  // Strip a Markdown fence if the model added one anyway.
  const fence = text.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fence) {
    text = fence[1].trim();
    degraded = true;
  }

  // Fall back to the outermost brace pair when there is prose around the JSON.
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
        /* handled below */
      }
    }
  }

  if (!parsed || typeof parsed !== "object") {
    // Total failure: keep the prose as the summary rather than losing it.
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
