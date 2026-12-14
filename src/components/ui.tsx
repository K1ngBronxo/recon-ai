import type { ButtonHTMLAttributes, CSSProperties, ReactNode } from "react";
import { Loader2 } from "lucide-react";

export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

export type AccentHue = "cobalt" | "tangerine" | "teal" | "violet" | "amber" | "rose";

export const ACCENT_VARS: Record<
  AccentHue,
  {
    color: string;
    solid: string;
    text: string;
    soft: string;
    border: string;
    ink: string;
  }
> = {
  cobalt: {
    color: "var(--accent)",
    solid: "var(--accent)",
    text: "var(--accent)",
    soft: "var(--accent-soft)",
    border: "var(--accent-border)",
    ink: "var(--accent-ink)",
  },
  tangerine: {
    color: "var(--warm)",
    solid: "var(--warm-solid)",
    text: "var(--warm-text)",
    soft: "var(--warm-soft)",
    border: "var(--warm-border)",
    ink: "var(--warm-ink)",
  },
  teal: {
    color: "var(--teal)",
    solid: "var(--teal-solid)",
    text: "var(--teal-text)",
    soft: "var(--teal-soft)",
    border: "var(--teal-border)",
    ink: "var(--teal-ink)",
  },
  violet: {
    color: "var(--violet)",
    solid: "var(--violet-solid)",
    text: "var(--violet-text)",
    soft: "var(--violet-soft)",
    border: "var(--violet-border)",
    ink: "var(--violet-ink)",
  },
  amber: {
    color: "var(--amber)",
    solid: "var(--amber-solid)",
    text: "var(--amber-text)",
    soft: "var(--amber-soft)",
    border: "var(--amber-border)",
    ink: "var(--amber-ink)",
  },
  rose: {
    color: "var(--rose)",
    solid: "var(--rose-solid)",
    text: "var(--rose-text)",
    soft: "var(--rose-soft)",
    border: "var(--rose-border)",
    ink: "var(--rose-ink)",
  },
};

export function Spinner({ size = 16, className }: { size?: number; className?: string }) {
  return <Loader2 size={size} className={cn("animate-spin", className ?? "text-accent")} />;
}

export function Card({
  children,
  className,
  onClick,
  title,
  style,
}: {
  children: ReactNode;
  className?: string;
  onClick?: () => void;
  title?: string;
  style?: CSSProperties;
}) {
  return (
    <div
      onClick={onClick}
      title={title}
      style={style}
      className={cn(
        "rounded-xl border border-line-200 bg-card",
        onClick && "cursor-pointer transition-colors hover:border-line-400",
        className
      )}
    >
      {children}
    </div>
  );
}

export type Tone =
  | "gold"
  | "green"
  | "red"
  | "amber"
  | "blue"
  | "gray"
  | "cobalt"
  | "tangerine"
  | "teal"
  | "violet"
  | "rose";

const TONES: Record<Tone, string> = {
  gold: "bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--accent-border)]",
  cobalt: "bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--accent-border)]",
  blue: "bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--accent-border)]",
  green: "bg-surface-200 text-heading border-line-200",
  teal: "bg-surface-200 text-heading border-line-200",
  red: "bg-[var(--rose-soft)] text-[var(--rose-text)] border-[var(--rose-border)]",
  rose: "bg-[var(--rose-soft)] text-[var(--rose-text)] border-[var(--rose-border)]",
  amber: "bg-[var(--amber-soft)] text-[var(--amber-text)] border-[var(--amber-border)]",
  tangerine: "bg-[var(--warm-soft)] text-[var(--warm-text)] border-[var(--warm-border)]",
  violet: "bg-surface-200 text-heading border-line-200",
  gray: "bg-surface-200 text-muted border-line-200",
};

export function Badge({
  tone = "gray",
  children,
  className,
}: {
  tone?: Tone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-xs font-medium",
        TONES[tone],
        className
      )}
    >
      {children}
    </span>
  );
}

type BtnVariant = "primary" | "ghost" | "outline" | "danger";

export function Btn({
  variant = "outline",
  size = "md",
  icon,
  children,
  className,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: BtnVariant;
  size?: "sm" | "md";
  icon?: ReactNode;
}) {
  const base =
    "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg font-medium transition-colors duration-150 disabled:pointer-events-none disabled:opacity-45 select-none";
  const sizes = { sm: "px-3 py-1.5 text-xs", md: "px-4 py-2 text-[13px]" };
  const variants: Record<BtnVariant, string> = {
    primary: "bg-accent text-accent-ink hover:bg-accent-hi",
    outline:
      "border border-line-200 bg-card text-heading hover:border-line-400 hover:bg-surface-200",
    ghost: "text-muted hover:bg-surface-200 hover:text-heading",
    danger:
      "border border-[var(--rose-border)] bg-[var(--rose-soft)] text-[var(--rose-text)] hover:opacity-90",
  };
  return (
    <button {...rest} className={cn(base, sizes[size], variants[variant], className)}>
      {icon}
      {children}
    </button>
  );
}

export function Stat({
  label,
  value,
  sub,
  icon,
  accent,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  icon?: ReactNode;
  accent?: AccentHue;
}) {
  const valueStyle =
    accent === "rose"
      ? { color: "var(--rose-text)" }
      : accent === "amber" || accent === "tangerine"
        ? { color: "var(--warm-text)" }
        : undefined;

  return (
    <Card className="p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-muted">{label}</span>
        {icon && <span className="shrink-0 text-muted">{icon}</span>}
      </div>
      <div
        className="mt-2 text-2xl font-semibold tracking-tight text-heading tabular-nums"
        style={valueStyle}
      >
        {value}
      </div>
      {sub ? (
        <div
          className="mt-1 truncate text-xs text-muted"
          title={typeof sub === "string" ? sub : undefined}
        >
          {sub}
        </div>
      ) : null}
    </Card>
  );
}

export function Chip({
  active,
  onClick,
  children,
  icon,
}: {
  active?: boolean;
  onClick?: () => void;
  children: ReactNode;
  icon?: ReactNode;
  accent?: AccentHue;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1 text-xs font-medium transition-colors",
        active
          ? "border-accent-border bg-accent-soft text-accent"
          : "border-line-200 bg-surface-200 text-heading hover:border-line-400"
      )}
    >
      {icon}
      {children}
    </button>
  );
}

export function SectionTitle({
  icon,
  title,
  right,
}: {
  icon?: ReactNode;
  title: string;
  right?: ReactNode;
  accent?: AccentHue;
}) {
  return (
    <div className="mb-3 flex items-center justify-between gap-2">
      <div className="flex items-center gap-2 text-sm font-semibold text-heading">
        {icon && <span className="shrink-0 text-muted">{icon}</span>}
        <span>{title}</span>
      </div>
      {right}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  body,
  action,
}: {
  icon: ReactNode;
  title: string;
  body?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-12 text-center">
      <div className="rounded-xl border border-line-200 bg-surface-200 p-3 text-muted">{icon}</div>
      <div className="text-base font-semibold text-heading">{title}</div>
      {body ? <div className="max-w-md text-sm leading-relaxed text-muted">{body}</div> : null}
      {action}
    </div>
  );
}

export function ProgressBar({ pct, label }: { pct: number; label: string }) {
  return (
    <div className="flex items-center gap-3">
      <div className="h-2 w-full max-w-[240px] overflow-hidden rounded-full bg-surface-300">
        <div
          className="h-full rounded-full bg-accent transition-all duration-300"
          style={{ width: `${Math.max(3, Math.min(100, pct))}%` }}
        />
      </div>
      <span className="truncate whitespace-nowrap text-xs text-muted">{label}</span>
    </div>
  );
}
