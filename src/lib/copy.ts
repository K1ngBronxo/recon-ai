// Single source of truth for user-facing claims about how each format is
// handled. Every screen that describes processing, retention or analysis depth
// must read from here so the product can never contradict itself.
//
// Accuracy rules baked into this file — each one is checkable against the code:
//   * Nothing is uploaded to RECON AI. There is no upload endpoint. Source
//     archives are unpacked in the browser, and APK/EXE are parsed from bytes
//     held in browser memory (see `lib/providers.ts`). We hold no server-side
//     copy of any file, so there is no retention window to quote.
//   * The only thing that leaves the device is the AI request: a compact
//     project digest plus a ranked shortlist of key files — never the whole
//     repository, and never the binary itself.
//   * APK is "Good" — package, declared and risky permissions, SDK hints,
//     native ABIs and DEX inventory read from the AndroidManifest string pool.
//     Class-level analysis would need a DEX decompiler, which we do not ship.
//   * EXE is "Basic binary inspection" — headers, section table, imported DLLs
//     and a filtered strings sample only. We do not disassemble, decompile or
//     lift protected code.

import type { SourceKind } from "./types";

/**
 * The one-line answer to "how long do you keep my files?"
 *
 * There is deliberately no hour count here. Nothing is stored, so a retention
 * window would be an invented number.
 */
export const RETENTION_ANSWER = "We never receive your files, so there is nothing to retain.";

/** Short badge form of the same claim. */
export const RETENTION_SHORT = "Never uploaded";

export const FORMAT_CLAIMS: Record<
  SourceKind,
  {
    /** Marketing label shown in the formats grid. */
    headline: string;
    /** Honest one-line depth statement. */
    depth: "Deep" | "Good" | "Basic";
    depthLabel: string;
    /** Where the bytes actually go. */
    processing: string;
    /** Where the analysis runs. */
    where: "browser" | "server";
    /** What the AI provider receives. */
    aiSees: string;
    retention: string;
  }
> = {
  github: {
    headline: "GitHub repositories",
    depth: "Deep",
    depthLabel: "Deep source analysis",
    processing: "Public repository files are fetched into your browser",
    where: "browser",
    aiSees:
      "A project digest plus a ranked shortlist of the most important files — never the whole repository.",
    retention: "Nothing is uploaded to us. Only the AI request leaves your device.",
  },
  zip: {
    headline: "ZIP archives (source)",
    depth: "Deep",
    depthLabel: "Deep source analysis",
    processing: "The archive is unpacked in your browser",
    where: "browser",
    aiSees:
      "A project digest plus a ranked shortlist of the most important files — never the whole archive.",
    retention: "Nothing is uploaded to us. Only the AI request leaves your device.",
  },
  folder: {
    headline: "Local folders",
    depth: "Deep",
    depthLabel: "Deep source analysis",
    processing: "Files are read in place through the browser's File System Access API",
    where: "browser",
    aiSees:
      "A project digest plus a ranked shortlist of the most important files — never the whole folder.",
    retention: "Nothing is uploaded to us. Only the AI request leaves your device.",
  },
  apk: {
    headline: "Android APKs",
    depth: "Good",
    depthLabel: "Good — manifest, permissions, SDKs",
    processing: "Unpacked and inspected in your browser — the APK is never uploaded",
    where: "browser",
    aiSees:
      "The manifest summary read from the string pool — package, declared and risky permissions, SDK hints, native ABIs and the DEX inventory — plus any endpoints found in the string pool.",
    retention: "Nothing is uploaded to us. Only the AI request leaves your device.",
  },
  exe: {
    headline: "Windows EXEs",
    depth: "Basic",
    depthLabel: "Basic binary inspection only",
    processing: "PE headers inspected in your browser — the file is never uploaded",
    where: "browser",
    aiSees:
      "File type and architecture, the section table, imported DLLs, runtime markers and a filtered strings sample.",
    retention: "Nothing is uploaded to us. Only the AI request leaves your device.",
  },
};

/** The three-line data-handling summary used on the landing page and trust page. */
export const DATA_HANDLING = [
  {
    title: "Nothing is uploaded to us",
    body: "There is no upload endpoint. GitHub repos, ZIPs and folders are unpacked in your browser, and APKs and EXEs are parsed from bytes held in browser memory. We never receive your files.",
  },
  {
    title: "Only the AI request leaves your device",
    body: "AI reports are built from a compact digest — languages, dependencies, a file tree, a ranked shortlist of key files and, for binaries, the manifest or header summary. Never the whole repository, never the binary. A dependency check additionally sends package names and versions to OSV.dev, and nothing else.",
  },
  {
    title: "Bring your own key",
    body: "The AI request is sent straight from your browser to your chosen provider with your own key, so we are not in the path at all. Nothing is relayed through our servers.",
  },
];

/** The "we are not a full RE suite" line, required by the brief. */
export const POSITIONING_CAVEAT =
  "Best for quick understanding and triage. For deep reverse engineering, pair with your favourite RE tools.";

export const POSITIONING_TAGLINE = "Understand any codebase or app in 60 seconds.";

export const POSITIONING_SUBHEAD =
  "Point RECON AI at a GitHub repo, ZIP, folder or APK. Get AI-powered architecture maps, plain-English explanations, and a security scan — free and open source, with your own AI key.";

/** Ordered by product priority. EXE is deliberately last. */
export const FORMAT_ORDER: SourceKind[] = ["github", "zip", "apk", "exe", "folder"];
