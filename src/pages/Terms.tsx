// Terms of Service.
//
// Written to be accurate for this product rather than copied from a template.
// Every claim about how the service behaves is checked against the code:
//   * the app is free and open source, with no trials, subscriptions or billing;
//   * files are never uploaded (see lib/copy.ts) — we cannot lose what we never
//     receive, so there is no retention window to promise;
//   * EXE analysis is basic binary inspection, not reverse engineering;
//   * AI requests use a key you supply and go straight from your browser to the
//     provider.
//
// NOT LEGAL ADVICE. This is an engineering-accurate draft. Have a lawyer review
// it before relying on it commercially, and fill in the entity details below.

import { Link } from "react-router-dom";
import { ArrowLeft, FileText } from "lucide-react";

const CONTACT = "the project repository's issue tracker";
const ENTITY = "RECON AI";
const LAST_UPDATED = "2026-12-14";

interface Section {
  title: string;
  body: string[];
  list?: string[];
}

const SECTIONS: Section[] = [
  {
    title: "1. The agreement",
    body: [
      `These terms govern your use of ${ENTITY}, a free, open-source web tool that produces AI-assisted summaries, architecture maps and security observations for software projects and application packages.`,
      "By using the service you accept these terms. If you are agreeing on behalf of an organisation, you confirm you may bind that organisation.",
    ],
  },
  {
    title: "2. What the service is, and what it is not",
    body: [
      "RECON AI is a fast first-look and triage tool. It helps you understand what a codebase or package appears to do, quickly.",
      "It is not a substitute for professional reverse-engineering suites, a formal security audit, or legal advice. Output is heuristic and AI-generated, and may be incomplete or wrong.",
    ],
    list: [
      "Windows EXE support is basic binary inspection: file type, headers, sections, imported libraries and a strings sample. We do not disassemble, decompile, unpack or defeat protections.",
      "Android APK support reads the manifest and string pool. We do not decompile DEX bytecode.",
      "Security findings are pattern-based heuristics. A clean report is not evidence that software is safe.",
      "AI output must be reviewed before you act on it. You are responsible for decisions you make from it.",
    ],
  },
  {
    title: "3. Free and open source",
    body: [
      "The software is free to use and its source code is available under the project's open-source licence. There are no trials, subscriptions, upgrades or paid plans.",
      "You supply your own AI provider key (or run a local model). Any charges from that provider are between you and the provider; we do not bill you and have no access to your key.",
    ],
  },
  {
    title: "4. Your responsibilities and acceptable use",
    body: [
      "You must only analyse code you are entitled to inspect — your own, your organisation's, or software whose licence permits it.",
      "You may not use the service to break the law, to infringe anyone's rights, or to circumvent technical protection measures.",
    ],
    list: [
      "Do not upload or point the service at material you have no right to access.",
      "Do not attempt to bypass rate limits, or use the service in a way that degrades it for others.",
      "Do not use the service to build a competing dataset by systematically harvesting its output.",
      "Do not probe, overload or interfere with the service or the infrastructure it depends on.",
    ],
  },
  {
    title: "5. Your content and our output",
    body: [
      "You keep all rights to the code and files you analyse. We claim no ownership over them, and we do not receive them — see the Privacy & Security page for exactly what leaves your device.",
      "You may use the reports we generate for any lawful purpose, including commercially.",
    ],
  },
  {
    title: "6. Availability",
    body: [
      "We aim to keep the service available but do not promise uninterrupted operation. The service depends on third parties — hosting and the AI provider you choose — and their outages are outside our control.",
      "We may change, suspend or retire features. Because the service is free, no refund is owed for unused time.",
    ],
  },
  {
    title: "7. Limitation of liability",
    body: [
      "To the maximum extent permitted by law, we are not liable for indirect, incidental or consequential losses, lost profits, or loss of data, arising from your use of the service.",
      "The service is provided free of charge and without warranties, to the maximum extent permitted by law.",
      "Nothing here limits liability that cannot lawfully be limited.",
    ],
  },
  {
    title: "8. Termination",
    body: [
      "You may stop using the service at any time.",
      "We may suspend or terminate access that breaches these terms, that we are required to act against by law, or that presents a security or fraud risk. Where practical we will tell you why.",
    ],
  },
  {
    title: "9. Changes to these terms",
    body: [
      "We may update these terms. Material changes will be announced in the product or by email before they take effect. Continuing to use the service after that means you accept the updated terms.",
    ],
  },
  {
    title: "10. Contact",
    body: [`Questions about these terms: ${CONTACT}.`],
  },
];

export default function Terms() {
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
            <FileText size={18} className="text-accent" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-heading">Terms of Service</h1>
        </div>

        <p className="mt-5 max-w-2xl text-[14px] leading-relaxed text-muted">
          Plain-language terms for a free, open-source developer tool. Last updated {LAST_UPDATED}.
        </p>

        <div className="mt-10 space-y-9">
          {SECTIONS.map((s) => (
            <section key={s.title}>
              <h2 className="text-[15px] font-semibold text-heading">{s.title}</h2>
              <div className="mt-2.5 space-y-3">
                {s.body.map((p, i) => (
                  <p key={i} className="text-[13.5px] leading-relaxed text-muted">
                    {p}
                  </p>
                ))}
                {s.list && (
                  <ul className="mt-1 space-y-2">
                    {s.list.map((item, i) => (
                      <li key={i} className="flex gap-2.5 text-[13.5px] leading-relaxed text-muted">
                        <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-gold-500/70" />
                        {item}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          ))}
        </div>

        <div className="mt-14 rounded-xl border border-amber-500/20 bg-amber-500/[0.05] p-5">
          <div className="text-[13px] font-semibold text-amber-700 dark:text-amber-300">Not legal advice</div>
          <p className="mt-2 text-[12.5px] leading-relaxed text-amber-700 dark:text-amber-300/80 dark:text-amber-300/80">
            These terms are written to be accurate about how this software behaves, and are a
            reasonable starting point — not a substitute for review by a qualified lawyer in the
            jurisdiction you operate in. The operating entity, governing law and registered address still
            need to be filled in before relying on these terms commercially.
          </p>
        </div>

        <div className="mt-8 flex flex-wrap gap-3">
          <Link
            to="/privacy"
            className="inline-flex items-center gap-2 rounded-lg border border-gold-500/30 bg-gold-500/10 px-4 py-2 text-[13px] font-medium text-accent-hi transition hover:bg-gold-500/15"
          >
            Privacy &amp; Security
          </Link>
          <Link
            to="/"
            className="inline-flex items-center gap-2 rounded-lg border border-line-300 bg-surface-200 px-4 py-2 text-[13px] font-medium text-heading transition hover:border-gold-500/40 hover:text-accent-hi"
          >
            <ArrowLeft size={14} />
            Back to the app
          </Link>
        </div>
      </main>
    </div>
  );
}
