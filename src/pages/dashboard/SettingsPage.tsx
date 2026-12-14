import { useEffect, useState } from "react";
import { Check, KeyRound, Loader2, Save, Sparkles } from "lucide-react";
import { useAuth } from "../../lib/auth";
import { loadSettings, saveSettings } from "../../lib/store";
import { PROVIDERS, getProvider } from "../../lib/providers/registry";
import type { Settings } from "../../lib/types";

export function SettingsPage() {
  const { user, profile } = useAuth();
  const [prefs, setPrefs] = useState<{ theme: "dark" | "light" }>({ theme: "light" });
  const [ai, setAi] = useState<Settings>(loadSettings);
  const [saving, setSaving] = useState<null | "prefs" | "ai">(null);
  const [saved, setSaved] = useState(false);

  // The theme is a per-device UI preference, so it lives in localStorage
  // rather than the account: signing in on another machine starts clean.
  // Applying it here too, not just reading: the pre-paint script in index.html
  // handles reloads, this handles the case where the class was never added.
  useEffect(() => {
    try {
      const raw = localStorage.getItem("recon.theme");
      if (raw === "light" || raw === "dark") {
        setPrefs({ theme: raw });
        setThemeClass(raw);
      }
    } catch {
      /* defaults */
    }
  }, []);

  /** One class per theme; `dark:` variants and the variables both key off these. */
  const setThemeClass = (theme: "dark" | "light") => {
    const root = document.documentElement;
    root.classList.toggle("light", theme === "light");
    root.classList.toggle("dark", theme !== "light");
  };

  /** Persist AND apply — a saved theme nobody applies is what shipped before. */
  const applyTheme = (theme: "dark" | "light") => {
    setThemeClass(theme);
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", theme === "light" ? "#f2f1ed" : "#16171a");
  };

  const flashSaved = () => {
    setSaved(true);
    window.setTimeout(() => setSaved(false), 2000);
  };

  const handleSavePrefs = async () => {
    setSaving("prefs");
    try {
      try {
        localStorage.setItem("recon.theme", prefs.theme);
        applyTheme(prefs.theme);
      } catch {
        /* storage unavailable — the preference still applies for this session */
        applyTheme(prefs.theme);
      }
      flashSaved();
    } finally {
      setSaving(null);
    }
  };

  const handleSaveAi = async () => {
    saveSettings(ai);
    setSaving("ai");
    await new Promise((r) => setTimeout(r, 300));
    setSaving(null);
    flashSaved();
  };

  return (
    <div className="mx-auto max-w-4xl px-5 py-8 sm:px-8">
      <div className="text-[12px] font-semibold uppercase tracking-[0.18em] text-accent">Settings</div>
      <h1 className="mt-1.5 text-[26px] font-bold tracking-tight text-heading sm:text-[30px]">Settings</h1>
      <p className="mt-1 text-[14px] text-muted">Manage your preferences and AI provider.</p>

      {/* Account summary */}
      <div className="mt-8 flex items-center gap-4 rounded-2xl border border-line-200 bg-surface-100 p-5">
        {profile?.photoURL || user?.photoURL ? (
          <img src={profile?.photoURL || user?.photoURL || ""} alt="" className="h-14 w-14 rounded-full object-cover ring-2 ring-gold-500/30" />
        ) : (
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-gold-500/15 text-xl font-bold text-accent-hi">
            {(profile?.name || user?.name || "U").slice(0, 1)}
          </div>
        )}
        <div className="min-w-0">
          <div className="text-[15px] font-semibold text-heading">{profile?.name || user?.name || "User"}</div>
          <div className="truncate text-[13px] text-muted">{profile?.email || user?.email || ""}</div>
          <div className="mt-1 inline-flex items-center gap-1.5 rounded-md bg-emerald-500/10 px-2 py-0.5 text-[11px] text-emerald-300">
            <Check size={11} /> Email account
          </div>
        </div>
      </div>

      {/* Preferences */}
      <div className="mt-6 rounded-2xl border border-line-200 bg-surface-100 p-6">
        <h2 className="text-[15px] font-semibold text-heading">Preferences</h2>
        <div className="mt-4 flex items-center justify-between gap-4">
          <div>
            <div className="text-[13.5px] text-heading">Theme</div>
            <div className="text-[12px] text-muted">Saved on this device and applied instantly.</div>
          </div>
          <div className="flex overflow-hidden rounded-xl border border-line-300">
            {(["dark", "light"] as const).map((t) => (
              <button
                key={t}
                onClick={() => {
                  setPrefs({ theme: t });
                  applyTheme(t);
                }}
                className={`px-4 py-2 text-[13px] font-medium capitalize transition ${
                  prefs.theme === t ? "bg-gold-500/15 text-accent-hi" : "text-muted hover:text-heading"
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>
        <div className="mt-5 flex items-center justify-end gap-2">
          {saved && (
            <span className="flex items-center gap-1 text-[12px] text-emerald-300">
              <Check size={13} /> Saved
            </span>
          )}
          <button
            onClick={handleSavePrefs}
            disabled={saving === "prefs"}
            className="inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-[13px] font-semibold text-accent-ink transition hover:bg-accent-hi disabled:opacity-50"
          >
            {saving === "prefs" ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
            Save preferences
          </button>
        </div>
      </div>

      {/* Open source */}
      <div className="mt-6 rounded-2xl border border-line-200 bg-surface-100 p-6">
        <div className="flex items-center gap-2">
          <Sparkles size={15} className="text-accent" />
          <h2 className="text-[15px] font-semibold text-heading">Free &amp; open source</h2>
        </div>
        <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted">
          Every feature is available to everyone. There are no plans, trials or payments — you only
          supply your own AI provider key (or a local model).
        </p>
      </div>

      {/* AI provider */}
      <div className="mt-6 rounded-2xl border border-line-200 bg-surface-100 p-6">
        <div className="flex items-center gap-2">
          <Sparkles size={15} className="text-accent" />
          <h2 className="text-[15px] font-semibold text-heading">AI provider</h2>
        </div>
        <p className="mt-1.5 text-[12.5px] text-muted">
          These preferences are also used by the workspace. Bring a key from any provider below, or
          point it at a local model.
        </p>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="text-[12.5px] font-medium text-heading">Provider</span>
            <select
              value={ai.provider}
              onChange={(e) => {
                const next = getProvider(e.target.value);
                setAi({
                  ...ai,
                  provider: next.id,
                  apiKey: ai.keys?.[next.id] ?? (next.id === ai.provider ? ai.apiKey : ""),
                  model: next.defaultModel || ai.model,
                });
              }}
              className="mt-1.5 w-full rounded-xl border border-line-300 bg-ink-850 px-3.5 py-2.5 text-[13.5px] text-heading outline-none transition focus:border-gold-500/50"
            >
              {PROVIDERS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-[12.5px] font-medium text-heading">Model</span>
            <input
              value={ai.model}
              onChange={(e) => setAi({ ...ai, model: e.target.value })}
              placeholder={getProvider(ai.provider).defaultModel || "model-name"}
              className="mt-1.5 w-full rounded-xl border border-line-300 bg-ink-850 px-3.5 py-2.5 font-mono text-[13px] text-heading outline-none transition focus:border-gold-500/50"
            />
          </label>
        </div>

        <label className="mt-4 block">
          <span className="flex items-center gap-1.5 text-[12.5px] font-medium text-heading">
            <KeyRound size={13} /> API key{" "}
            {getProvider(ai.provider).keyOptional && <span className="text-faint">(not required)</span>}
          </span>
          <input
            type="password"
            value={ai.keys?.[ai.provider] ?? ai.apiKey}
            onChange={(e) =>
              setAi({
                ...ai,
                apiKey: e.target.value,
                keys: { ...(ai.keys ?? {}), [ai.provider]: e.target.value },
              })
            }
            placeholder={getProvider(ai.provider).keyHint ?? "your API key"}
            autoComplete="off"
            className="mt-1.5 w-full rounded-xl border border-line-300 bg-ink-850 px-3.5 py-2.5 font-mono text-[13px] text-heading outline-none transition focus:border-gold-500/50"
          />
        </label>

        <div className="mt-5 flex items-center justify-end gap-2">
          {saved && (
            <span className="flex items-center gap-1 text-[12px] text-emerald-300">
              <Check size={13} /> Saved
            </span>
          )}
          <button
            onClick={handleSaveAi}
            disabled={saving === "ai"}
            className="inline-flex items-center gap-2 rounded-xl bg-accent text-accent-ink px-4 py-2 text-[13px] font-semibold text-accent-ink transition hover:bg-accent-hi disabled:opacity-50"
          >
            {saving === "ai" ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
            Save AI settings
          </button>
        </div>
      </div>
    </div>
  );
}
