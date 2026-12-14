// Chat question suggestions (Task 5).
//
// Two kinds, deliberately:
//   * STATIC_SUGGESTIONS — the generic starting points from the brief. They are
//     always available and always make sense, so a brand-new user is never
//     staring at an empty box.
//   * suggestQuestions() — three questions derived from *this* project, so the
//     chat feels like it already read the code. These are generated locally
//     from the scan result, which means they cost nothing, work with no API
//     key, and cannot hallucinate a file that does not exist.

import type { ProjectAnalysis } from "../types";

/** The generic starting points. Order matters — most useful first. */
export const STATIC_SUGGESTIONS: string[] = [
  "Where is authentication handled?",
  "What happens when a user signs up?",
  "List all API calls to external services",
  "What are the biggest security risks?",
  "Explain the database schema",
  "How would I add a new feature?",
];

/** Signals we look for in paths, and the question each one earns. */
const PATH_SIGNALS: Array<{ test: RegExp; question: string }> = [
  { test: /(^|\/)(auth|login|session|oauth|jwt|passport|identity)/i, question: "Walk me through the authentication flow end to end." },
  { test: /(^|\/)(routes?|controllers?|handlers?|api|endpoints?|resolvers?)/i, question: "What are the main API endpoints and what does each one do?" },
  { test: /(^|\/)(db|database|models?|schema|migrations?|prisma|sequelize|typeorm|entities)/i, question: "Explain the data model and how the tables or collections relate." },
  { test: /(^|\/)(store|state|redux|zustand|context|hooks?)/i, question: "How is application state managed and shared across the app?" },
  { test: /(^|\/)(test|spec|__tests__)/i, question: "How is this project tested, and what is the coverage like?" },
  { test: /(^|\/)(config|settings|env)/i, question: "What configuration does this project need before it will run?" },
  { test: /(^|\/)(billing|payments?|stripe|checkout|subscription)/i, question: "How does billing and subscription handling work?" },
  { test: /(^|\/)(components?|ui|views?|pages?|screens?)/i, question: "How are the UI components organised and composed?" },
  { test: /(^|\/)(workers?|jobs?|queue|schedulers?|cron)/i, question: "What background or scheduled work does this project run?" },
  { test: /(^|\/)(deploy|docker|k8s|terraform|\.github)/i, question: "How is this project built and deployed?" },
];

/**
 * Three questions tailored to this specific project.
 *
 * Ranking is by how much of the project a signal actually explains: an entry
 * point beats a generic folder match, and a live security finding beats
 * everything, because it is the thing a user most wants to ask about.
 */
export function suggestQuestions(a: ProjectAnalysis): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (q: string) => {
    if (q && !seen.has(q) && out.length < 3) {
      seen.add(q);
      out.push(q);
    }
  };

  // 1. A high-severity finding is the single most interesting thing in most scans.
  const high = a.security.filter((f) => f.severity === "high");
  if (high.length) {
    const where = high.find((f) => f.file)?.file;
    add(where ? `Is the issue in ${where} exploitable, and how would I fix it?` : "What are the biggest security risks here?");
  }

  // 2. Ask about the actual entry point when we found one.
  const entry = a.entryPoints[0];
  if (entry) add(`Trace what happens from ${entry} when the app starts.`);

  // 3. Then whatever the file layout suggests, most-signalled first.
  const paths = a.flat.filter((f) => !f.isDir).map((f) => f.path);
  const hits: Array<{ question: string; count: number }> = [];
  for (const sig of PATH_SIGNALS) {
    const count = paths.filter((p) => sig.test.test(p)).length;
    if (count > 0) hits.push({ question: sig.question, count });
  }
  hits.sort((x, y) => y.count - x.count);
  for (const h of hits) add(h.question);

  // 4. Fall back to something that is always answerable from the digest.
  if (a.frameworks.length) add(`Why was ${a.frameworks[0].name} chosen, and where does it shape the design?`);
  if (a.deps.length) add("Which dependencies are riskiest to keep updating?");
  add("Summarise the architecture as if I were joining the team tomorrow.");
  add("What would you refactor first, and why?");

  return out.slice(0, 3);
}

/**
 * Extract file paths a chat answer refers to, so they can be made clickable.
 *
 * Only paths that exist in the project are returned — that is what stops the
 * UI from rendering a dead link when the model invents a filename.
 */
export function citedPaths(answer: string, known: Set<string>): string[] {
  if (!answer) return [];
  const found = new Set<string>();

  // Backticked spans are the model's strongest signal of "this is a file".
  for (const m of answer.matchAll(/`([^`\n]+)`/g)) {
    const candidate = m[1].trim().replace(/:\d+(:\d+)?$/, "");
    if (known.has(candidate)) found.add(candidate);
  }

  // Bare paths mentioned in prose, e.g. "src/auth/session.ts handles this".
  for (const m of answer.matchAll(/(?:^|[\s(])([\w./-]+\.[A-Za-z]{1,8})(?=[\s).,;:]|$)/g)) {
    const candidate = m[1].replace(/^\.\//, "");
    if (known.has(candidate)) found.add(candidate);
  }

  return Array.from(found).slice(0, 12);
}
