import {
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from "react";
import { AlertTriangle, ChevronDown, HelpCircle } from "lucide-react";
import { cn } from "@/lib/utils";

/** Animated count-up for numeric KPIs — gives the stat tiles a bit of life. */
function CountUp({ value, duration = 650 }: { value: number; duration?: number }) {
  const [n, setN] = useState(0);
  const target = useRef(value);
  target.current = value;
  useEffect(() => {
    let raf = 0;
    const start = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setN(Math.round(target.current * eased));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);
  return <>{n.toLocaleString()}</>;
}

type IconType = ComponentType<{ size?: number | string; className?: string }>;

type Tone = "brand" | "gray" | "success" | "warning" | "error";

const toneClasses: Record<Tone, string> = {
  brand: "bg-brand-50 text-brand-700 ring-brand-200",
  gray: "bg-gray-100 text-gray-700 ring-gray-200",
  success: "bg-success-50 text-success-700 ring-success-200",
  warning: "bg-warning-50 text-warning-700 ring-warning-200",
  error: "bg-error-50 text-error-700 ring-error-200",
};

export function Badge({
  children,
  tone = "gray",
  className,
}: {
  children: ReactNode;
  tone?: Tone;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset",
        toneClasses[tone],
        className
      )}
    >
      {children}
    </span>
  );
}

export function Card({
  children,
  className,
  accent = false,
}: {
  children: ReactNode;
  className?: string;
  /** Brand top-accent bar (a clean "official" signature for proof cards). */
  accent?: boolean;
}) {
  return (
    <div
      className={cn(
        "rounded-2xl border border-gray-200 bg-white shadow-sm",
        accent && "border-t-[3px] border-t-brand-600",
        className
      )}
    >
      {children}
    </div>
  );
}

/**
 * Segmented control — the canonical toggle/tab-pill group. Replaces the
 * hand-rolled `inline-flex rounded-lg border p-0.5` button groups that were
 * duplicated across Concept Mapping, Relationships, Knowledge Graph and the
 * Graph Database page, so every in-page view switcher looks identical.
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  size = "md",
  className,
}: {
  options: { value: T; label: string; icon?: IconType }[];
  value: T;
  onChange: (value: T) => void;
  size?: "sm" | "md";
  className?: string;
}) {
  return (
    <div
      className={cn(
        "inline-flex items-center gap-0.5 rounded-lg border border-gray-200 bg-white p-0.5",
        className
      )}
    >
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            onClick={() => onChange(o.value)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md font-medium transition-colors",
              size === "sm" ? "px-2.5 py-1 text-xs" : "px-3 py-1.5 text-sm",
              active
                ? "bg-brand-600 text-white shadow-xs"
                : "text-gray-500 hover:bg-gray-50 hover:text-gray-800"
            )}
          >
            {o.icon && <o.icon size={size === "sm" ? 13 : 15} />}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * In-card section header — one consistent treatment for the small headings that
 * sit above tables/blocks inside a page (title + optional InfoTip + hint +
 * actions). Standardizes the ad-hoc h2/h3/h4 + eyebrow mix the pages grew.
 */
export function SectionHeading({
  title,
  hint,
  tip,
  actions,
  className,
}: {
  title: ReactNode;
  hint?: ReactNode;
  tip?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mb-3 flex items-end justify-between gap-3", className)}>
      <div className="min-w-0">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold text-gray-900">
          {title}
          {tip && <InfoTip text={tip} />}
        </h3>
        {hint && <p className="mt-0.5 text-xs text-gray-500">{hint}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  );
}

export function SectionTitle({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div>
        <h2 className="text-lg font-semibold text-gray-900">{title}</h2>
        {description && (
          <p className="mt-0.5 text-sm text-gray-500">{description}</p>
        )}
      </div>
      {action}
    </div>
  );
}

/** Top KPI tile, matching the screenshot's stage summary cards. */
export function StatTile({
  code,
  value,
  label,
  caption,
  icon: Icon,
  highlight = false,
}: {
  code: string;
  value: ReactNode;
  label: string;
  caption?: string;
  icon?: IconType;
  highlight?: boolean;
}) {
  return (
    <div
      className={cn(
        "lift relative flex flex-col rounded-2xl border p-5",
        highlight
          ? "border-brand-700 bg-brand-700 text-white shadow-lg"
          : "border-gray-200 bg-white shadow-sm"
      )}
    >
      <div className="flex items-center justify-between">
        <span
          className={cn(
            "eyebrow text-[10px] font-semibold",
            highlight ? "text-brand-100" : "text-gray-400"
          )}
        >
          {code}
        </span>
        {Icon && (
          <Icon
            size={16}
            className={highlight ? "text-brand-100" : "text-gray-300"}
          />
        )}
      </div>
      <span
        className={cn(
          "mt-3 text-3xl font-bold tracking-tight",
          highlight ? "text-white" : "text-gray-900"
        )}
      >
        {typeof value === "number" ? <CountUp value={value} /> : value}
      </span>
      <span
        className={cn(
          "mt-1 text-sm font-medium",
          highlight ? "text-white" : "text-gray-700"
        )}
      >
        {label}
      </span>
      {caption && (
        <span
          className={cn(
            "mt-0.5 text-xs",
            highlight ? "text-brand-100" : "text-gray-400"
          )}
        >
          {caption}
        </span>
      )}
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: IconType;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-gray-300 bg-gray-50 px-6 py-14 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-white text-gray-400 shadow-xs ring-1 ring-gray-200">
        <Icon size={22} />
      </div>
      <h3 className="mt-4 text-base font-semibold text-gray-900">{title}</h3>
      {description && (
        <p className="mt-1 max-w-md text-sm text-gray-500">{description}</p>
      )}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

type ButtonVariant = "primary" | "secondary" | "ghost";

export function Button({
  children,
  variant = "primary",
  icon: Icon,
  className,
  ...props
}: {
  children: ReactNode;
  variant?: ButtonVariant;
  icon?: IconType;
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const variants: Record<ButtonVariant, string> = {
    primary:
      "bg-brand-600 text-white hover:bg-brand-700 shadow-xs disabled:opacity-50",
    secondary:
      "bg-white text-gray-700 ring-1 ring-inset ring-gray-300 hover:bg-gray-50 disabled:opacity-50",
    ghost: "text-gray-600 hover:bg-gray-100 disabled:opacity-50",
  };
  return (
    <button
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-sm font-semibold transition-all active:scale-[0.97] disabled:cursor-not-allowed",
        variants[variant],
        className
      )}
      {...props}
    >
      {Icon && <Icon size={16} />}
      {children}
    </button>
  );
}

/**
 * Professional inline error/warning notice: icon + title + explanation, with an
 * optional action slot (e.g. Retry / Reconnect). Used for org connect/retrieve
 * and parse failures so the friendly server messages render cleanly.
 */
export function ErrorNotice({
  title,
  message,
  tone = "error",
  action,
}: {
  title: string;
  message: ReactNode;
  tone?: "error" | "warning";
  action?: ReactNode;
}) {
  const t =
    tone === "warning"
      ? {
          box: "border-warning-200 bg-warning-50",
          icon: "text-warning-600",
          head: "text-warning-800",
          body: "text-warning-700",
        }
      : {
          box: "border-error-200 bg-error-50",
          icon: "text-error-600",
          head: "text-error-800",
          body: "text-error-700",
        };
  return (
    <div
      className={cn(
        "mt-4 flex items-start gap-3 rounded-xl border px-4 py-3.5",
        t.box
      )}
    >
      <div
        className={cn(
          "mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/70 ring-1 ring-inset",
          tone === "warning" ? "ring-warning-200" : "ring-error-200",
          t.icon
        )}
      >
        <AlertTriangle size={15} />
      </div>
      <div className="min-w-0 flex-1">
        <p className={cn("text-sm font-semibold", t.head)}>{title}</p>
        <p className={cn("mt-0.5 text-sm leading-relaxed", t.body)}>{message}</p>
        {action && <div className="mt-2.5 flex flex-wrap items-center gap-2">{action}</div>}
      </div>
    </div>
  );
}

/**
 * "Detail one click away" — a collapsible disclosure that hides technical
 * content (ec: URIs, raw confidence, shape names) behind a quiet toggle, so the
 * plain-English summary leads and the engineering detail is opt-in.
 */
export function TechnicalDetail({
  children,
  label = "technical detail",
  className,
}: {
  children: ReactNode;
  label?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className={className}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1 text-xs font-semibold text-gray-400 transition-colors hover:text-gray-600"
      >
        <ChevronDown
          size={13}
          className={cn("transition-transform", open && "rotate-180")}
        />
        {open ? `Hide ${label}` : `Show ${label}`}
      </button>
      {open && (
        <div className="mt-2 rounded-lg border border-gray-100 bg-gray-50 px-3 py-2 font-mono text-[11px] leading-relaxed text-gray-600">
          {children}
        </div>
      )}
    </div>
  );
}

/**
 * A small "?" affordance that explains a term on hover — the other half of the
 * plain-English layer. Pairs with the glossary so jargon always has a one-line
 * explanation a click/hover away.
 */
export function InfoTip({
  text,
  className,
}: {
  text: ReactNode;
  className?: string;
}) {
  return (
    <span className={cn("group relative inline-flex align-middle", className)}>
      <HelpCircle
        size={13}
        className="cursor-help text-gray-300 transition-colors group-hover:text-gray-500"
      />
      <span
        role="tooltip"
        className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-1.5 w-56 -translate-x-1/2 rounded-lg bg-gray-900 px-3 py-2 text-xs font-medium leading-snug text-white opacity-0 shadow-lg transition-opacity duration-150 group-hover:opacity-100"
      >
        {text}
      </span>
    </span>
  );
}

export function ProgressBar({ value }: { value: number }) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-gray-100">
      <div
        className="h-full rounded-full bg-brand-500 transition-all"
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}
