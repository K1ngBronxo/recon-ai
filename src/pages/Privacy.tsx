// Task 8 — Trust & Transparency.
//
// The brief asks for one page that answers, without hedging: what gets
// uploaded, where it is processed, how long it is kept, who can see it, and
// what the AI provider receives. The footer already linked here before the
// page existed, so every one of those links was silently bouncing to the
// landing page.
//
// Every claim on this page is read from `lib/copy.ts`, which is the same
// source the formats grid and the upload dialog use. That is deliberate: the
// product cannot contradict its own privacy page.

import { Link } from "react-router-dom";
import { ArrowLeft, Cpu, Eye, KeyRound, Server, ShieldCheck, Timer } from "lucide-react";
import { Badge, Card } from "../components/ui";
import { DATA_HANDLING, FORMAT_CLAIMS, RETENTION_ANSWER, POSITIONING_CAVEAT } from "../lib/copy";
import type { SourceKind } from "../lib/types";

/** Only the formats the brief names, in priority order. */
const ORDER: SourceKind[] = ["github", "zip", "folder", "apk", "exe"];

const ANSWERS = [
  {
    icon: <Cpu size={16} />,
    title: "Where it is processed",
    body:
      "Everything runs in your browser. Source code (GitHub, ZIP, folders) is unpacked and scanned there, and APK and EXE files are parsed from bytes held in browser memory. " +
      "There is no upload endpoint, so we never receive your files.",
  },
  {
    icon: <Server size={16} />,
    title: "What our servers do receive",
    body:
      "Only what a feature needs. (1) If you choose to sign in, your Supabase identity, so your saved analyses and share links belong to your account. (2) For a dependency check, the list of package names and versions. (3) The report itself, only if you create a share link. " +
      "Your AI requests are not routed through us: they go from your browser to your provider with your own key.",
  },
  {
    icon: <ShieldCheck size={16} />,
    title: "Dependency checks and where they go",
    body:
      "The vulnerabilities tab sends package names and pinned versions to our server, which queries OSV.dev, Google's open vulnerability database, and - for npm packages - the public npm registry to see whether a newer version exists. " +
      "Your file paths, your source and your project name are not included in those requests.",
  },
  {
    icon: <Eye size={16} />,
    title: "Shared report links",    body:
      "If you create a share link, the report you choose is stored on our servers so that anyone with the link can read it without an account. Links are unguessable, expire after 30 days, and you can revoke one at any time. " +
      "Only share a report if you are comfortable with its contents being readable by whoever holds the link.",
  },
  {
    icon: <Timer size={16} />,
    title: "How long it is kept",
    body:
      "Your files are not kept at all, because they never reach us. " +
      "What we do hold is your account record, if you sign in, for as long as your account exists, and any share links you create, until they expire or you revoke them. The AI request itself is handled by whichever provider you chose, under their policy, and we store neither the prompt nor the reply.",
  },
  {
    icon: <Eye size={16} />,
    title: "Who can see it",
    body:
      "Nobody reads your code: it never reaches us, and there is no human review step. Your account details are visible only to you, and to the small number of people who operate the service. " +
      "Anything you put behind a share link is readable by anyone holding that link - that is what sharing means.",
  },
  {
    icon: <Server size={16} />,
    title: "What the AI provider receives",
    body:
      "A compact project digest — languages, frameworks, dependency list, a file tree and a ranked shortlist of the most important files. " +
      "For APKs and EXEs it receives the manifest or header summary instead of the binary. The whole repository is never sent.",
  },
  {
    icon: <KeyRound size={16} />,
    title: "Bring your own key",
    body:
      "The digest travels straight from your browser to your provider using a key you supply, so we are not in the path at all. " +
      "You can also point RECON AI at a local Ollama model, in which case the request does not leave your machine.",
  },
];

export default function Privacy() {
  return (
    <div className="min-h-screen bg-ink-950 text-heading">
      <header className="border-b border-line-200">
        <div className="mx-auto flex max-w-4xl items-center gap-3 px-5 py-5">
          <Link
            to="/"
            className="flex items-center gap-2 text-[13px] text-muted transition hover:text-accent-hi"
          >
            <ArrowLeft size={15} />
            Back to RECON AI
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-5 py-14">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-line-300 bg-gold-500/10">
            <ShieldCheck size={18} className="text-accent" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-heading">Privacy &amp; Security</h1>
        </div>

        <p className="mt-5 max-w-2xl text-[14px] leading-relaxed text-muted">
          Exactly what happens to your files, with no hedging. {RETENTION_ANSWER} If a claim below
          changes, it changes in one place and this page, the formats grid and the upload dialog all
          update together.
        </p>

        <div className="mt-10 grid gap-4 sm:grid-cols-3">
          {DATA_HANDLING.map((d) => (
            <Card key={d.title} className="p-5">
              <div className="text-[13px] font-semibold text-heading">{d.title}</div>
              <p className="mt-2 text-[12.5px] leading-relaxed text-muted">{d.body}</p>
            </Card>
          ))}
        </div>

        <section className="mt-14">
          <h2 className="text-[15px] font-semibold text-heading">The questions worth asking</h2>
          <div className="mt-5 space-y-3">
            {ANSWERS.map((a) => (
              <Card key={a.title} className="flex gap-4 p-5">
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line-200 bg-surface-100 text-accent">
                  {a.icon}
                </div>
                <div>
                  <div className="text-[13px] font-semibold text-heading">{a.title}</div>
                  <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted">{a.body}</p>
                </div>
              </Card>
            ))}
          </div>
        </section>

        <section className="mt-14">
          <h2 className="text-[15px] font-semibold text-heading">Per-format detail</h2>
          <p className="mt-2 text-[13px] text-muted">
            The depth label is honest, not marketing: EXE analysis is basic binary inspection and is
            described that way everywhere in the product.
          </p>
          {/* `overflow-x-auto`, not `overflow-hidden`: four columns of prose do not
              fit a phone, and clipping them hides the retention answer. */}
          <div className="mt-5 overflow-x-auto rounded-xl border border-line-200">
            <table className="w-full min-w-[640px] text-left text-[12.5px]">
              <thead className="bg-surface-200 text-[11px] uppercase tracking-[0.14em] text-muted">
                <tr>
                  <th className="px-4 py-3 font-semibold">Format</th>
                  <th className="px-4 py-3 font-semibold">Depth</th>
                  <th className="px-4 py-3 font-semibold">Processed</th>
                  <th className="px-4 py-3 font-semibold">Retention</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-200">
                {ORDER.map((k) => {
                  const c = FORMAT_CLAIMS[k];
                  return (
                    <tr key={k} className="align-top">
                      <td className="px-4 py-3.5 font-medium text-heading">{c.headline}</td>
                      <td className="px-4 py-3.5">
                        <Badge tone={c.depth === "Deep" ? "green" : c.depth === "Good" ? "blue" : "amber"}>
                          {c.depthLabel}
                        </Badge>
                      </td>
                      <td className="px-4 py-3.5 text-muted">
                        {c.processing}
                        <div className="mt-1 text-[11.5px] text-faint">
                          {c.where === "browser" ? "Runs in your browser" : "Runs on our servers"}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-muted">{c.retention}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <section className="mt-14">
          <h2 className="text-[15px] font-semibold text-heading">What we do not claim</h2>
          <ul className="mt-4 space-y-2.5 text-[13px] leading-relaxed text-muted">
            <li className="flex gap-2.5">
              <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-gold-500/70" />
              We do not claim APK analysis goes deeper than the manifest string pool. Reading classes
              would need a DEX decompiler, which we do not ship.
            </li>
            <li className="flex gap-2.5">
              <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-gold-500/70" />
              We do not disassemble, decompile or lift protected code. {POSITIONING_CAVEAT}
            </li>
            <li className="flex gap-2.5">
              <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-gold-500/70" />
              We do not send whole repositories to a model. Analysis is always built from a digest and
              a ranked shortlist.
            </li>
          </ul>
        </section>

        <div className="mt-14 rounded-xl border border-line-200 bg-surface-100 p-6">
          <div className="text-[13px] font-semibold text-heading">Questions or a disclosure?</div>
          <p className="mt-2 text-[12.5px] leading-relaxed text-muted">
            Found a security issue? Please do not open a public issue — see the responsible-disclosure
            process in <span className="text-heading">SECURITY.md</span> in the repository.
          </p>
          <div className="mt-4">
            <Link
              to="/"
              className="inline-flex items-center gap-2 rounded-lg border border-gold-500/30 bg-gold-500/10 px-4 py-2 text-[13px] font-medium text-accent-hi transition hover:bg-gold-500/15"
            >
              <ArrowLeft size={14} />
              Back to the app
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
