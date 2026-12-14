// The AI provider settings dialog.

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
      const client = createClient({
        ...s,
        provider: def.id,
        apiKey: currentKey,
        model: s.model || def.defaultModel,
      });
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
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4 sm:items-center">
      <div className="my-auto w-full max-w-2xl animate-fadeUp rounded-xl border border-line-200 bg-card shadow-lift-hover">
        <div className="flex items-center justify-between border-b border-line-200 px-5 py-4">
          <h2 className="text-base font-semibold text-heading">AI provider</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted transition-colors hover:bg-surface-200 hover:text-heading"
            aria-label="Close settings"
          >
            <X size={18} />
          </button>
        </div>

        <div className="space-y-5 p-5">
          <p className="text-[13px] leading-relaxed text-muted">
            Bring your own key from any provider below, or point it at a local model. Requests go
            straight from this browser to the provider, so your code never reaches our servers.
          </p>

          {/* Provider grid */}
          <div>
            <label className="mb-2 block text-xs font-medium text-muted">Provider</label>
            <div className="grid gap-2 sm:grid-cols-3">
              {BYOK_PROVIDERS.map((p) => {
                const active = def.id === p.id;
                const hasKey = Boolean(s.keys?.[p.id]);
                return (
                  <button
                    type="button"
                    key={p.id}
                    onClick={() => chooseProvider(p.id)}
                    className={cn(
                      "relative rounded-lg border p-3 text-left transition-colors",
                      active
                        ? "border-accent-border bg-accent-soft"
                        : "border-line-200 bg-surface-200 hover:border-line-400"
                    )}
                  >
                    <div
                      className={cn(
                        "flex items-center gap-1.5 text-[13px] font-semibold",
                        active ? "text-accent" : "text-heading"
                      )}
                    >
                      {p.label}
                      {hasKey && !active && <Check size={12} className="text-accent" />}
                    </div>
                    <div className="mt-1 text-xs leading-snug text-muted">{p.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* API key */}
          <div>
            <label className="mb-2 flex items-center gap-1.5 text-xs font-medium text-muted">
              <KeyRound size={12} />
              {def.label} API key
              {def.keyOptional && <span className="text-faint">(not required)</span>}
            </label>
            <div className="flex gap-2">
              <input
                type={showKey ? "text" : "password"}
                value={currentKey}
                onChange={(e) => setKey(e.target.value)}
                placeholder={def.keyHint ?? (def.keyOptional ? "Not needed" : "Your API key")}
                autoComplete="off"
                spellCheck={false}
                className="min-w-0 flex-1 rounded-lg border border-line-300 bg-surface-200 px-3 py-2 font-mono text-[13px] text-heading placeholder:font-sans placeholder:text-faint outline-none focus:border-accent"
              />
              <Btn
                type="button"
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
                className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-accent underline-offset-2 hover:underline"
              >
                <ExternalLink size={12} />
                Get a key
              </a>
            )}
            <div className="mt-1.5 text-xs text-muted">
              Stored only in this browser, per provider. Never sent anywhere except {def.label}.
            </div>
          </div>

          {/* Base URL */}
          {def.editableBaseUrl && (
            <div>
              <label className="mb-2 flex items-center gap-1.5 text-xs font-medium text-muted">
                <Server size={12} />
                Endpoint
              </label>
              <input
                value={effectiveBaseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                placeholder={def.baseUrl || "https://your-endpoint/v1"}
                spellCheck={false}
                className="w-full rounded-lg border border-line-300 bg-surface-200 px-3 py-2 font-mono text-[13px] text-heading placeholder:font-sans placeholder:text-faint outline-none focus:border-accent"
              />
              <div className="mt-1.5 text-xs text-muted">
                Point this at your own gateway, Azure deployment, or a local server. Must be
                OpenAI-compatible.
              </div>
            </div>
          )}

          {/* Model */}
          <div>
            <label className="mb-2 block text-xs font-medium text-muted">Model</label>
            {models.length > 0 && !customModel ? (
              <select
                value={s.model}
                onChange={(e) => {
                  if (e.target.value === "__custom") setCustomModel(true);
                  else setS({ ...s, model: e.target.value });
                }}
                className="w-full rounded-lg border border-line-300 bg-surface-200 px-3 py-2 text-[13px] text-heading outline-none focus:border-accent"
              >
                {models.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
                <option value="__custom">Custom model name…</option>
              </select>
            ) : (
              <div className="flex gap-2">
                <input
                  value={s.model}
                  onChange={(e) => setS({ ...s, model: e.target.value })}
                  placeholder={def.defaultModel || "model-name"}
                  spellCheck={false}
                  className="min-w-0 flex-1 rounded-lg border border-line-300 bg-surface-200 px-3 py-2 font-mono text-[13px] text-heading placeholder:font-sans placeholder:text-faint outline-none focus:border-accent"
                />
                {models.length > 0 && (
                  <Btn type="button" onClick={() => setCustomModel(false)}>
                    List
                  </Btn>
                )}
              </div>
            )}
            <div className="mt-1.5 text-xs text-muted">
              Any model name the provider accepts works, including one not listed here.
            </div>
          </div>

          {def.id === "ollama" && (
            <div className="rounded-xl border border-line-200 bg-surface-200 px-4 py-3 text-xs leading-relaxed text-muted">
              Make sure the model is pulled:{" "}
              <code className="font-mono text-heading">ollama pull {s.model || "llama3.2"}</code>.
              Local models never leave your machine.
            </div>
          )}

          {result && (
            <div
              className="rounded-xl border px-4 py-3 text-[13px] font-medium leading-relaxed"
              style={
                result.ok
                  ? {
                      borderColor: "var(--accent-border)",
                      background: "var(--accent-soft)",
                      color: "var(--accent)",
                    }
                  : {
                      borderColor: "var(--rose-border)",
                      background: "var(--rose-soft)",
                      color: "var(--rose-text)",
                    }
              }
            >
              {result.ok ? `Connected. Model replied: ${result.msg}` : result.msg}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line-200 pt-4">
            <Btn type="button" onClick={test} disabled={testing}>
              {testing ? <Loader2 size={13} className="animate-spin" /> : null}
              {testing ? "Testing…" : "Test connection"}
            </Btn>
            <Btn type="button" variant="primary" icon={<Save size={13} />} onClick={save}>
              Save
            </Btn>
          </div>
        </div>
      </div>
    </div>
  );
}
