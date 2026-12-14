import { useEffect, useRef, useState } from "react";
import { Bot, FileText, Send, User, X } from "lucide-react";
import type { ChatMsg } from "../lib/types";
import { Btn, cn } from "./ui";
import { Markdown } from "../lib/markdown";
import { citedPaths } from "../lib/recon/suggest";

const QUICK_PROMPTS: string[] = [
  "Summarize the project",
  "Explain the architecture",
  "Where is authentication?",
  "How are users stored?",
  "Find database models",
  "Where is routing handled?",
];

function MessageBubble({
  msg,
  model,
  knownPaths,
  onOpenFile,
}: {
  msg: ChatMsg;
  model: string;
  knownPaths?: Set<string>;
  onOpenFile?: (path: string) => void;
}) {
  const isUser = msg.role === "user";
  const cited = !isUser && knownPaths ? citedPaths(msg.content, knownPaths) : [];
  return (
    <div className={cn("flex gap-3", isUser ? "flex-row-reverse" : "flex-row")}>
      <div
        className={cn(
          "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border",
          isUser
            ? "border-accent-border bg-accent-soft text-accent"
            : "border-line-200 bg-surface-200 text-muted"
        )}
      >
        {isUser ? <User size={14} /> : <Bot size={14} />}
      </div>

      <div className={cn("flex max-w-[85%] flex-col", isUser ? "items-end" : "items-start")}>
        <div
          className={cn(
            "rounded-xl border px-3 py-2 text-[13px] leading-relaxed",
            isUser
              ? "border-accent-border bg-accent-soft text-heading"
              : "border-line-200 bg-surface-200 text-heading"
          )}
        >
          {isUser ? (
            <div className="whitespace-pre-wrap">{msg.content}</div>
          ) : (
            <Markdown md={msg.content} />
          )}
        </div>

        {!isUser && cited.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {cited.map((p) => (
              <button
                type="button"
                key={p}
                onClick={() => onOpenFile?.(p)}
                title={onOpenFile ? `Open ${p}` : p}
                className="flex items-center gap-1.5 rounded-lg border border-line-200 bg-card px-2 py-1 font-mono text-xs text-heading transition-colors hover:border-line-400 hover:text-accent"
              >
                <FileText size={12} className="text-muted" />
                {p}
              </button>
            ))}
          </div>
        )}

        <div className="mt-1 flex items-center gap-2 text-xs text-faint">
          <span className="font-medium text-muted">{isUser ? "You" : "RECON"}</span>
          {!isUser && (
            <>
              <span className="h-3 w-px bg-line-200" aria-hidden="true" />
              <span className="truncate">{model}</span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export function ChatPanel({
  messages,
  busy,
  model,
  hasKey,
  selectedFile,
  suggestions,
  knownPaths,
  onSend,
  onOpenSettings,
  onOpenFile,
  open,
  onClose,
}: {
  messages: ChatMsg[];
  busy: boolean;
  model: string;
  hasKey: boolean;
  selectedFile: string | null;
  suggestions?: string[];
  knownPaths?: Set<string>;
  onSend: (text: string) => void;
  onOpenSettings: () => void;
  onOpenFile?: (path: string) => void;
  /** Controlled by the "Ask AI" button in the top bar; closed by default. */
  open?: boolean;
  onClose?: () => void;
}) {
  const [input, setInput] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Only auto-scroll when there are messages; keep empty panel scrolled to the top.
  useEffect(() => {
    if (!open) return;
    if (messages.length > 0) {
      scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
    } else if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  }, [messages, busy, open]);

  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 140)}px`;
    }
  }, [input]);

  if (!open) return null;

  const send = () => {
    const t = input.trim();
    if (!t || busy) return;
    setInput("");
    onSend(t);
  };

  const hasMessages = messages.length > 0;
  const questionList: string[] = suggestions?.length
    ? [...suggestions, ...QUICK_PROMPTS.filter((q) => !suggestions.includes(q)).slice(0, 3)]
    : QUICK_PROMPTS;

  return (
    <>
      {onClose && (
        <div
          onClick={onClose}
          className="fixed inset-0 z-30 bg-black/40 lg:hidden"
          aria-hidden="true"
        />
      )}

      <aside className="flex w-[340px] shrink-0 flex-col border-l border-line-200 bg-card max-lg:fixed max-lg:inset-y-0 max-lg:right-0 max-lg:z-40 max-lg:w-[min(368px,100vw)] max-lg:shadow-lift-hover xl:w-[368px]">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-line-200 px-4 py-3">
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold text-heading">Project assistant</div>
            <div className="truncate text-xs text-muted">
              {hasKey ? model : "No AI provider configured"}
            </div>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close assistant"
              className="rounded-lg p-1.5 text-muted transition-colors hover:bg-surface-200 hover:text-heading"
            >
              <X size={16} />
            </button>
          )}
        </div>

        {/* File context indicator */}
        {selectedFile && (
          <div className="mx-4 mt-3 flex items-center gap-2 rounded-lg border border-line-200 bg-surface-200 px-3 py-2">
            <FileText size={13} className="shrink-0 text-muted" />
            <span className="min-w-0 flex-1 truncate font-mono text-xs text-heading">
              {selectedFile}
            </span>
            <span className="shrink-0 text-xs text-muted">In context</span>
          </div>
        )}

        {/* Messages or plain empty state */}
        <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
          {!hasMessages ? (
            <div className="space-y-5">
              <div className="space-y-3">
                <p className="text-[13px] leading-relaxed text-muted">
                  {hasKey
                    ? "Ask questions about this repository. Answers cite project files you can click to open."
                    : "Bring an OpenRouter, OpenAI, Anthropic, or Google key, or use local Ollama. Keys stay in your browser."}
                </p>
                {!hasKey && (
                  <Btn variant="outline" size="sm" onClick={onOpenSettings}>
                    Provider settings
                  </Btn>
                )}
              </div>

              <div>
                <div className="mb-2 text-xs font-medium text-muted">Suggested questions</div>
                <div className="divide-y divide-line-100 border-t border-line-100">
                  {questionList.map((q) => (
                    <button
                      type="button"
                      key={q}
                      onClick={() => onSend(q)}
                      className="block w-full rounded-lg px-2 py-2 text-left text-[13px] text-heading transition-colors hover:bg-surface-200"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {messages.map((m, i) => (
                <MessageBubble
                  key={i}
                  msg={m}
                  model={model}
                  knownPaths={knownPaths}
                  onOpenFile={onOpenFile}
                />
              ))}

              {busy && (
                <div className="flex gap-3">
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-line-200 bg-surface-200 text-muted">
                    <Bot size={14} />
                  </div>
                  <div className="flex items-center gap-2 rounded-xl border border-line-200 bg-surface-200 px-3 py-2">
                    <span className="typing-dot" />
                    <span className="typing-dot" />
                    <span className="typing-dot" />
                    <span className="ml-1 text-xs text-muted">Thinking…</span>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Input area */}
        <div className="border-t border-line-200 bg-card p-3">
          <div className="flex items-end gap-2">
            <div className="relative flex-1">
              <textarea
                ref={textareaRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    send();
                  }
                }}
                rows={1}
                placeholder={
                  hasKey ? "Ask about the project…" : "Ask a question (configure key in settings)…"
                }
                className="w-full resize-none rounded-lg border border-line-300 bg-surface-200 px-3 py-2 text-[13px] text-heading placeholder:text-faint outline-none transition-colors focus:border-accent"
              />
            </div>
            <button
              type="button"
              onClick={send}
              disabled={!input.trim() || busy}
              aria-label="Send message"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-ink transition-colors hover:bg-accent-hi disabled:opacity-40"
            >
              <Send size={15} />
            </button>
          </div>
          <div className="mt-2 flex items-center justify-between text-xs text-faint">
            <span>Shift+Enter for newline</span>
            <span>Context capped</span>
          </div>
        </div>
      </aside>
    </>
  );
}
