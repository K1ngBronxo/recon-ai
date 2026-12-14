// Per-analysis chat metering, client side.
//
// WHAT MOVED OUT OF THIS FILE
// This used to be the plan's source of truth: it decided whether an analysis was
// allowed, and it read the plan from localStorage. Both were wrong — a plan read
// from localStorage is a plan the user can grant themselves.
//
// The app is now free and BYOK, so the only thing left here is a client-only
// convenience: counting chat turns *within one analysis*, so a future composer
// can show how many messages have been sent. Entitlement gating is gone.

const K_CHAT = "recon.chat.v1";

interface ChatLedger {
  /** analysisId → messages sent. */
  counts: Record<string, number>;
}

function load(): ChatLedger {
  try {
    const raw = localStorage.getItem(K_CHAT);
    const parsed = raw ? (JSON.parse(raw) as ChatLedger) : null;
    if (parsed && typeof parsed.counts === "object" && parsed.counts) {
      return { counts: parsed.counts };
    }
  } catch {
    /* storage unavailable */
  }
  return { counts: {} };
}

function save(ledger: ChatLedger): void {
  try {
    localStorage.setItem(K_CHAT, JSON.stringify(ledger));
  } catch {
    /* storage unavailable — the cap degrades to per-page-load */
  }
}

export interface ChatGate {
  allowed: boolean;
  remaining: number;
  limit: number;
}

/**
 * Can another chat message be sent in this analysis?
 *
 * `limit` is an optional client-side cap (`Infinity` means no cap).
 */
export function checkChatAllowed(analysisId: string, limit: number): ChatGate {
  if (limit === Infinity) return { allowed: true, remaining: Infinity, limit };
  if (limit <= 0) return { allowed: false, remaining: 0, limit: 0 };

  const used = load().counts[analysisId] ?? 0;
  const remaining = Math.max(0, limit - used);
  return { allowed: remaining > 0, remaining, limit };
}

export function recordChat(analysisId: string): void {
  const ledger = load();
  ledger.counts[analysisId] = (ledger.counts[analysisId] ?? 0) + 1;
  save(ledger);
}

export function chatUsed(analysisId: string): number {
  return load().counts[analysisId] ?? 0;
}

export function resetChatLedger(): void {
  try {
    localStorage.removeItem(K_CHAT);
  } catch {
    /* ignore */
  }
}
