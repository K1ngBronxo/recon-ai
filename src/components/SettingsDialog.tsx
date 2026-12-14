// The AI provider settings dialog.
//
// The provider list comes from `lib/providers/registry.ts`, which is the same
// table `createClient` resolves against. Before this, the dialog hardcoded two
// providers while the client implemented five, so OpenAI, Anthropic and Google
// were unreachable from the UI.
//
// Keys are stored per provider in `settings.keys`, so switching provider does
// not lose the key you already entered. Everything stays in localStorage and is
// sent only to the provider you chose.

import { useEffect, useMemo, useState } from "react";
import { Check, ExternalLink, Eye, EyeOff, KeyRound, Loader2, Save, Server, X } from "lucide-react";
import type { Settings } from "../lib/types";
import { createClient } from "../lib/recon/ai";
import { BYOK_PROVIDERS, PROVIDER_MODELS, getProvider } from "../lib/providers/registry";
import { Btn, cn } from "./ui";

export function SettingsDialog({
  open,
  settings,
  onClose,
  onSave,
}: {
  open: boolean;
  settings: Settings;
  onClose: () => void;
  onSave: (s: Settings) => void;
}) {
  const [s, setS] = useState<Settings>(settings);
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [customModel, setCustomModel] = useState(false);

  useEffect(() => {
    if (open) {
      setS(settings);
      setResult(null);
      setShowKey(false);
    }
  }, [open, settings]);

  const def = useMemo(() => getProvider(s.provider), [s.provider]);
  const models = PROVIDER_MODELS[def.id] ?? [];

  useEffect(() => {
    setCustomModel(models.length > 0 && !models.includes(s.model));
    // Only when the provider changes; typing in the model box must not flip it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [def.id]);

  if (!open) return null;

  const currentKey = s.keys?.[def.id] ?? (def.id === settings.provider ? s.apiKey : "") ?? "";
  const effectiveBaseUrl = s.baseUrls?.[def.id] ?? def.baseUrl;

  const setKey = (value: string) => {
    setS({
      ...s,
      apiKey: value,
      keys: { ...(s.keys ?? {}), [def.id]: value },
      ...(def.id === settings.provider ? {} : { provider: def.id }),
    });
  };

  const setBaseUrl = (value: string) => {
    setS({ ...s, baseUrls: { ...(s.baseUrls ?? {}), [def.id]: value } });
  };

  const chooseProvider = (id: string) => {
    const next = getProvider(id);
    const stored = s.keys?.[id];
    const switching = s.provider !== id;
    // The model MUST follow the provider: carrying `gpt-4o-mini` over to Groq
    // guaranteed a 404 "model not found" the moment someone switched providers
    // — the single most common BYOK failure. Only keep the model when the user
    // typed a custom one themselves.
    const modelFromOldList = (PROVIDER_MODELS[s.provider] ?? []).includes(s.model || "");
    const resetModel = switching && (modelFromOldList || !s.model);
    setS({
      ...s,
      provider: id,
      apiKey: stored ?? "",
      model: resetModel ? next.defaultModel : s.model || next.defaultModel,
    });
    setResult(null);
  };

  const test = async () => {
    setTesting(true);
    setResult(null);
    try {
      const client = createClient({ ...s, provider: def.id, apiKey: currentKey, model: s.model || def.defaultModel });
      // Resolve the endpoint the client will actually hit and check reachability
      // rules BEFORE the request, so mixed content / config errors are specific.
      const baseOverride = s.baseUrls?.[def.id]?.trim();
      const endpoint =
        def.transport === "ollama"
          ? `${(baseOverride || s.ollamaUrl || def.baseUrl).replace(/\/+$/, "")}/api/chat`
          : def.transport === "openai"
            ? `${(baseOverride || def.baseUrl).replace(/\/+$/, "")}/chat/completions`
            : `${(baseOverride || def.baseUrl).replace(/\/+$/, "")}/messages`;
      try {
        new URL(endpoint);
      } catch {
        setResult({ ok: false, msg: `"${baseOverride ?? def.baseUrl}" is not a valid endpoint URL.` });
        setTesting(false);
        return;
      }
      const reply = await client.chat([{ role: "user", content: "Reply with exactly: OK" }], {
        temperature: 0,
      });
      setResult({ ok: true, msg: reply.slice(0, 80) });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      // A browser fetch failure on a cross-origin call is almost always CORS or
      // a typo'd endpoint — say that instead of the useless "Failed to fetch".
      const friendly = /failed to fetch|networkerror|load failed/i.test(msg)
        ? `Could not reach ${def.label}. Check the endpoint URL, your connection, and whether the provider allows browser requests (CORS). Local servers (Ollama, vLLM) may need CORS enabled.`
        : msg;
      setResult({ ok: false, msg: friendly });
    } finally {
      setTesting(false);
    }
  };

  const save = () => {
    onSave({
      ...s,
      provider: def.id,
      apiKey: currentKey,
      model: s.model || def.defaultModel,
      keys: { ...(s.keys ?? {}), [def.id]: currentKey },
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink-950/70 p-4 backdrop-blur-sm sm:items-center">
      <div className="my-auto w-full max-w-2xl animate-fadeUp rounded-2xl border border-line-300 bg-ink-850 shadow-card">
        <div className="flex items-center justify-between border-b border-line-100 px-5 py-4">
          <h2 className="text-base font-semibold text-heading">AI provider</h2>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted transition hover:bg-surface-300 hover:text-heading"
            aria-label="Close settings"
          >
            <X size={18} />
          </button>
        </div>

        <div className="space-y-5 p-5">
          <p className="text-[12.5px] leading-relaxed text-muted">
            Bring your own key from any provider below, or point it at a local model. Requests go
            straight from this browser to the provider, so your code never reaches our servers.
          </p>

          {/* Provider grid */}
          <div>
            <label className="mb-2 block text-xs font-medium uppercase tracking-wider text-muted">
              Provider
            </label>
            <div className="grid gap-2 sm:grid-cols-3">
              {BYOK_PROVIDERS.map((p) => {
                const active = def.id === p.id;
                const hasKey = Boolean(s.keys?.[p.id]);
                return (
                  <button
                    key={p.id}
                    onClick={() => chooseProvider(p.id)}
                    className={cn(
                      "relative rounded-xl border p-3 text-left transition",
                      active
                        ? "border-gold-500/50 bg-gold-500/10"
                        : "border-line-300 bg-surface-200 hover:border-line-500"
                    )}
                  >
                    <div className="flex items-center gap-1.5 text-[13px] font-medium text-heading">
                      {p.label}
                      {hasKey && !active && <Check size={11} className="text-emerald-400" />}
                    </div>
                    <div className="mt-0.5 text-[11px] leading-snug text-muted">{p.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* API key */}
          <div>
            <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-muted">
              <KeyRound size={12} />
              {def.label} API key
              {def.keyOptional && <span className="text-faint">(not required)</span>}
            </label>
            <div className="flex gap-2">
              <input
                type={showKey ? "text" : "password"}
                value={currentKey}
                onChange={(e) => setKey(e.target.value)}
                placeholder={def.keyHint ?? (def.keyOptional ? "not needed" : "your API key")}
                autoComplete="off"
                spellCheck={false}
                className="min-w-0 flex-1 rounded-xl border border-line-300 bg-ink-800 px-3 py-2 font-mono text-[12.5px] text-heading placeholder-zinc-600 outline-none focus:border-gold-500/50"
              />
              <Btn
                onClick={() => setShowKey((v) => !v)}
                icon={showKey ? <EyeOff size={13} /> : <Eye size={13} />}
              >
                {showKey ? "Hide" : "Show"}
              </Btn>
            </div>
            {def.keyUrl && (
              <a
                href={def.keyUrl}
                target="_blank"
                rel="noreferrer noopener"
                className="mt-1.5 inline-flex items-center gap-1 text-[11px] text-accent-hi/80 hover:text-accent-hi"
              >
                <ExternalLink size={11} />
                Get a key
              </a>
            )}
            <div className="mt-1.5 text-[11px] text-faint">
              Stored only in this browser, per provider. Never sent anywhere except {def.label}.
            </div>
          </div>

          {/* Base URL, for providers that allow one */}
          {def.editableBaseUrl && (
            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-muted">
                <Server size={12} />
                Endpoint
              </label>
              <input
                value={effectiveBaseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                placeholder={def.baseUrl || "https://your-endpoint/v1"}
                spellCheck={false}
                className="w-full rounded-xl border border-line-300 bg-ink-800 px-3 py-2 font-mono text-[12.5px] text-heading placeholder-zinc-600 outline-none focus:border-gold-500/50"
              />
              <div className="mt-1.5 text-[11px] text-faint">
                Point this at your own gateway, Azure deployment, or a local server. Must be
                OpenAI-compatible.
              </div>
            </div>
          )}

          {/* Model */}
          <div>
            <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted">
              Model
            </label>
            {models.length > 0 && !customModel ? (
              <select
                value={s.model}
                onChange={(e) => {
                  if (e.target.value === "__custom") setCustomModel(true);
                  else setS({ ...s, model: e.target.value });
                }}
                className="w-full rounded-xl border border-line-300 bg-ink-800 px-3 py-2 text-[13px] text-heading outline-none focus:border-gold-500/50"
              >
                {models.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
                <option value="__custom">Custom model name...</option>
              </select>
            ) : (
              <div className="flex gap-2">
                <input
                  value={s.model}
                  onChange={(e) => setS({ ...s, model: e.target.value })}
                  placeholder={def.defaultModel || "model-name"}
                  spellCheck={false}
                  className="min-w-0 flex-1 rounded-xl border border-line-300 bg-ink-800 px-3 py-2 font-mono text-[12.5px] text-heading placeholder-zinc-600 outline-none focus:border-gold-500/50"
                />
                {models.length > 0 && <Btn onClick={() => setCustomModel(false)}>List</Btn>}
              </div>
            )}
            <div className="mt-1.5 text-[11px] text-faint">
              Any model name the provider accepts works, including one not listed here.
            </div>
          </div>

          {def.id === "ollama" && (
            <div className="rounded-xl border border-line-100 bg-surface-100 px-4 py-3 text-[11.5px] leading-relaxed text-muted">
              Make sure the model is pulled:{" "}
              <code className="text-accent-hi">ollama pull {s.model || "llama3.2"}</code>. Local
              models never leave your machine.
            </div>
          )}

          {result && (
            <div
              className={cn(
                "rounded-xl border px-4 py-3 text-[12.5px] leading-relaxed",
                result.ok
                  ? "border-emerald-500/25 bg-emerald-500/[0.07] text-emerald-700 dark:text-emerald-300"
                  : "border-red-500/25 bg-red-500/[0.07] text-red-700 dark:text-red-300"
              )}
            >
              {result.ok ? `Connected. Model replied: ${result.msg}` : result.msg}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line-100 pt-4">
            <Btn onClick={test} disabled={testing}>
              {testing ? <Loader2 size={13} className="animate-spin" /> : null}
              {testing ? "Testing..." : "Test connection"}
            </Btn>
            <Btn variant="primary" icon={<Save size={13} />} onClick={save}>
              Save
            </Btn>
          </div>
        </div>
      </div>
    </div>
  );
}
