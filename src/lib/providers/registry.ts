// The AI provider registry.
//
// ONE TABLE, EVERY PROVIDER. `createClient` in `recon/ai.ts` and the provider
// picker in the settings dialogs both read from here, so adding a provider is a
// single entry rather than a change in four places. Before this existed the
// settings dialog offered exactly two providers (OpenRouter and Ollama) while
// the client quietly implemented five, so choosing OpenAI, Anthropic or Google
// was impossible from the UI even though the code supported them.
//
// TRANSPORT
// Almost every provider now speaks the OpenAI chat-completions shape. The
// exceptions are Anthropic (its own messages API) and Google (generateContent).
// Those two are marked so the client routes them correctly; everything else is
// `openai` and shares one request builder.
//
// The base URL is user-editable for the OpenAI-compatible providers, which
// covers Azure OpenAI, a company gateway, LiteLLM, vLLM, LM Studio, and any
// other self-hosted endpoint without needing a code change.

export type ProviderTransport = "openai" | "anthropic" | "google" | "ollama";

export interface ProviderDef {
  id: string;
  label: string;
  /** One-line description for the picker. */
  desc: string;
  transport: ProviderTransport;
  /** Chat-completions base, ending in `/v1`. Empty for providers with no URL. */
  baseUrl: string;
  /** A sensible default model. */
  defaultModel: string;
  /** Where the user gets a key. Shown as a link. */
  keyUrl?: string;
  /** Placeholder for the key input. */
  keyHint?: string;
  /** The key is not required (local servers). */
  keyOptional?: boolean;
  /** Whether the base URL may be edited by the user. */
  editableBaseUrl?: boolean;
}

export const PROVIDERS: ProviderDef[] = [
  {
    id: "openrouter",
    label: "OpenRouter",
    desc: "One key, hundreds of models",
    transport: "openai",
    baseUrl: "https://openrouter.ai/api/v1",
    defaultModel: "openrouter/auto",
    keyUrl: "https://openrouter.ai/keys",
    keyHint: "sk-or-v1-...",
    editableBaseUrl: true,
  },
  {
    id: "openai",
    label: "OpenAI",
    desc: "GPT models",
    transport: "openai",
    baseUrl: "https://api.openai.com/v1",
    defaultModel: "gpt-4o-mini",
    keyUrl: "https://platform.openai.com/api-keys",
    keyHint: "sk-...",
    editableBaseUrl: true,
  },
  {
    id: "anthropic",
    label: "Anthropic",
    desc: "Claude models",
    transport: "anthropic",
    baseUrl: "https://api.anthropic.com/v1",
    defaultModel: "claude-sonnet-4-20250514",
    keyUrl: "https://console.anthropic.com/settings/keys",
    keyHint: "sk-ant-...",
    editableBaseUrl: false,
  },
  {
    id: "google",
    label: "Google Gemini",
    desc: "Gemini models",
    transport: "google",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    defaultModel: "gemini-2.5-flash",
    keyUrl: "https://aistudio.google.com/app/apikey",
    keyHint: "AIza...",
    editableBaseUrl: false,
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    desc: "Very cheap, strong at code",
    transport: "openai",
    baseUrl: "https://api.deepseek.com/v1",
    defaultModel: "deepseek-chat",
    keyUrl: "https://platform.deepseek.com/api_keys",
    keyHint: "sk-...",
    editableBaseUrl: true,
  },
  {
    id: "groq",
    label: "Groq",
    desc: "Extremely fast inference",
    transport: "openai",
    baseUrl: "https://api.groq.com/openai/v1",
    defaultModel: "llama-3.3-70b-versatile",
    keyUrl: "https://console.groq.com/keys",
    keyHint: "gsk_...",
    editableBaseUrl: true,
  },
  {
    id: "mistral",
    label: "Mistral",
    desc: "Mistral and Codestral",
    transport: "openai",
    baseUrl: "https://api.mistral.ai/v1",
    defaultModel: "mistral-large-latest",
    keyUrl: "https://console.mistral.ai/api-keys",
    editableBaseUrl: true,
  },
  {
    id: "xai",
    label: "xAI Grok",
    desc: "Grok models",
    transport: "openai",
    baseUrl: "https://api.x.ai/v1",
    defaultModel: "grok-2-latest",
    keyUrl: "https://console.x.ai",
    keyHint: "xai-...",
    editableBaseUrl: true,
  },
  {
    id: "together",
    label: "Together AI",
    desc: "Open-weight models",
    transport: "openai",
    baseUrl: "https://api.together.xyz/v1",
    defaultModel: "meta-llama/Llama-3.3-70B-Instruct-Turbo",
    keyUrl: "https://api.together.ai/settings/api-keys",
    editableBaseUrl: true,
  },
  {
    id: "fireworks",
    label: "Fireworks",
    desc: "Fast open-weight models",
    transport: "openai",
    baseUrl: "https://api.fireworks.ai/inference/v1",
    defaultModel: "accounts/fireworks/models/llama-v3p3-70b-instruct",
    keyUrl: "https://fireworks.ai/account/api-keys",
    editableBaseUrl: true,
  },
  {
    id: "perplexity",
    label: "Perplexity",
    desc: "Search-augmented models",
    transport: "openai",
    baseUrl: "https://api.perplexity.ai",
    defaultModel: "sonar",
    keyUrl: "https://www.perplexity.ai/settings/api",
    keyHint: "pplx-...",
    editableBaseUrl: true,
  },
  {
    id: "ollama",
    label: "Ollama",
    desc: "Local, private, free",
    transport: "ollama",
    baseUrl: "http://localhost:11434",
    defaultModel: "llama3.2",
    keyOptional: true,
    editableBaseUrl: true,
  },
  {
    id: "custom",
    label: "Custom / self-hosted",
    desc: "Any OpenAI-compatible URL",
    transport: "openai",
    baseUrl: "http://localhost:8000/v1",
    defaultModel: "",
    keyOptional: true,
    editableBaseUrl: true,
  },
];

const BY_ID = new Map(PROVIDERS.map((p) => [p.id, p]));

export function getProvider(id: string): ProviderDef {
  return BY_ID.get(id) ?? BY_ID.get("openrouter")!;
}

export function isKnownProvider(id: string): boolean {
  return BY_ID.has(id);
}

/** Every provider requires the user's own key (or a local server). */
export const BYOK_PROVIDERS = PROVIDERS;

/** Suggested models per provider, for the datalist in the settings UI. */
export const PROVIDER_MODELS: Record<string, string[]> = {
  openrouter: [
    "openrouter/auto",
    "anthropic/claude-sonnet-4",
    "openai/gpt-4o-mini",
    "deepseek/deepseek-chat",
    "google/gemini-2.5-flash",
    "meta-llama/llama-3.3-70b-instruct",
    "qwen/qwen-2.5-72b-instruct",
  ],
  openai: ["gpt-4o-mini", "gpt-4o", "gpt-4.1", "gpt-4.1-mini", "o4-mini"],
  anthropic: ["claude-sonnet-4-20250514", "claude-opus-4-20250514", "claude-3-5-haiku-20241022"],
  google: ["gemini-2.5-flash", "gemini-2.5-pro", "gemini-2.0-flash"],
  deepseek: ["deepseek-chat", "deepseek-reasoner"],
  groq: ["llama-3.3-70b-versatile", "llama-3.1-8b-instant", "mixtral-8x7b-32768"],
  mistral: ["mistral-large-latest", "mistral-small-latest", "codestral-latest"],
  xai: ["grok-2-latest", "grok-beta"],
  together: ["meta-llama/Llama-3.3-70B-Instruct-Turbo", "Qwen/Qwen2.5-72B-Instruct-Turbo"],
  fireworks: ["accounts/fireworks/models/llama-v3p3-70b-instruct"],
  perplexity: ["sonar", "sonar-pro"],
  ollama: ["llama3.2", "llama3.1", "qwen2.5-coder", "deepseek-coder-v2", "codellama"],
  custom: [],
};

/**
 * Every provider id, for validating a stored setting.
 *
 * `Settings.provider` was previously a closed union of five ids; it is now an
 * open string so a provider can be added without touching the type, and this
 * list is what the settings UI validates against.
 */
export const PROVIDER_IDS: string[] = PROVIDERS.map((p) => p.id);
