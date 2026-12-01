import type {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react';
import { AlertTriangle, CheckCircle2, Info, Loader2, X } from 'lucide-react';
import { STATUS_STYLES } from '../lib/format';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline';
type ButtonSize = 'sm' | 'md' | 'lg';

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary:
    'bg-night-900 text-white hover:bg-night-800 shadow-sm disabled:bg-night-900/40 focus-visible:outline-night-900',
  secondary:
    'bg-emerald-flow text-night-900 hover:brightness-105 shadow-sm disabled:opacity-50 font-semibold',
  ghost: 'text-ink-soft hover:bg-white hover:text-ink',
  danger: 'bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-50',
  outline: 'border border-line bg-white text-ink hover:border-night-900/30 hover:bg-mist',
};

const BUTTON_SIZES: Record<ButtonSize, string> = {
  sm: 'px-3 py-1.5 text-xs gap-1.5',
  md: 'px-4 py-2.5 text-sm gap-2',
  lg: 'px-6 py-3 text-sm gap-2',
};

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  icon,
  children,
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: ReactNode;
}) {
  return (
    <button
      {...props}
      disabled={props.disabled || loading}
      className={`inline-flex items-center justify-center rounded-xl font-medium transition-all duration-200 disabled:cursor-not-allowed ${BUTTON_VARIANTS[variant]} ${BUTTON_SIZES[size]} ${className}`}
    >
      {loading ? <Loader2 size={16} className="animate-spin" /> : icon}
      {children}
    </button>
  );
}

export function Card({
  children,
  className = '',
  padded = true,
}: {
  children: ReactNode;
  className?: string;
  padded?: boolean;
}) {
  return <div className={`pf-card ${padded ? 'p-5 sm:p-6' : ''} ${className}`}>{children}</div>;
}

export function CardTitle({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-4 flex items-start justify-between gap-3">
      <div>
        <h2 className="text-base font-semibold text-ink">{title}</h2>
        {subtitle ? <p className="mt-0.5 text-xs text-ink-soft">{subtitle}</p> : null}
      </div>
      {action}
    </div>
  );
}

const BADGE_TONES: Record<string, string> = {
  success: 'bg-emerald-50 text-[#1B6B4E] ring-emerald-200',
  warning: 'bg-amber-50 text-amber-700 ring-amber-200',
  danger: 'bg-rose-50 text-rose-700 ring-rose-200',
  info: 'bg-sky-50 text-sky-700 ring-sky-200',
  neutral: 'bg-slate-100 text-slate-600 ring-slate-200',
};

export function Badge({
  status,
  label,
  tone,
  children,
}: {
  status?: string;
  label?: string;
  tone?: string;
  children?: ReactNode;
}) {
  const style = status ? STATUS_STYLES[status] : undefined;
  const className = tone ? BADGE_TONES[tone] ?? BADGE_TONES.neutral : style?.className ?? BADGE_TONES.neutral;
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset ${className}`}
    >
      {children ?? label ?? style?.label ?? status ?? ''}
    </span>
  );
}

export function Field({
  label,
  hint,
  error,
  children,
  className = '',
}: {
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={`block ${className}`}>
      <span className="pf-label">{label}</span>
      {children}
      {error ? <span className="mt-1 block text-xs text-rose-600">{error}</span> : null}
      {!error && hint ? <span className="mt-1 block text-xs text-ink-soft">{hint}</span> : null}
    </label>
  );
}

export function Input({ className = '', ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`pf-input ${className}`} />;
}

export function Select({ className = '', children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select {...props} className={`pf-input appearance-none bg-white pr-9 ${className}`}>
      {children}
    </select>
  );
}

export function Textarea({ className = '', ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={`pf-input min-h-[90px] resize-y ${className}`} />;
}

export function Alert({
  tone = 'info',
  title,
  children,
  onClose,
}: {
  tone?: 'info' | 'success' | 'warning' | 'error';
  title?: string;
  children?: ReactNode;
  onClose?: () => void;
}) {
  const tones = {
    info: 'bg-sky-50 text-sky-900 ring-sky-200',
    success: 'bg-emerald-soft text-night-800 ring-emerald-flow/40',
    warning: 'bg-amber-50 text-amber-900 ring-amber-200',
    error: 'bg-rose-50 text-rose-900 ring-rose-200',
  } as const;
  const Icon = tone === 'success' ? CheckCircle2 : tone === 'warning' || tone === 'error' ? AlertTriangle : Info;
  return (
    <div className={`flex items-start gap-2.5 rounded-xl px-3.5 py-3 text-sm ring-1 ring-inset ${tones[tone]}`}>
      <Icon size={17} className="mt-0.5 shrink-0" />
      <div className="flex-1">
        {title ? <p className="font-semibold">{title}</p> : null}
        {children ? <div className="text-[13px] leading-relaxed opacity-90">{children}</div> : null}
      </div>
      {onClose ? (
        <button type="button" onClick={onClose} className="rounded p-0.5 opacity-60 hover:opacity-100">
          <X size={15} />
        </button>
      ) : null}
    </div>
  );
}

export function Spinner({ label = 'Chargement…' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-12 text-sm text-ink-soft">
      <Loader2 size={18} className="animate-spin text-emerald-flow" />
      {label}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-line bg-mist/60 px-6 py-12 text-center">
      {icon ? <div className="mb-3 text-emerald-flow">{icon}</div> : null}
      <p className="text-sm font-semibold text-ink">{title}</p>
      {description ? <p className="mt-1 max-w-sm text-xs text-ink-soft">{description}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
  wide = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-night-950/45 p-0 backdrop-blur-sm sm:items-center sm:p-4">
      <div
        className={`max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl ${wide ? 'sm:max-w-3xl' : 'sm:max-w-lg'} animate-fade-up`}
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <h3 className="text-base font-semibold text-ink">{title}</h3>
          <button onClick={onClose} className="rounded-lg p-1.5 text-ink-soft hover:bg-mist" aria-label="Fermer">
            <X size={18} />
          </button>
        </div>
        <div className="px-5 py-5">{children}</div>
        {footer ? <div className="border-t border-line px-5 py-4">{footer}</div> : null}
      </div>
    </div>
  );
}

export function Progress({
  used = 0,
  limit = -1,
  label,
  value,
}: {
  used?: number;
  limit?: number;
  label?: string;
  value?: number;
}) {
  if (value !== undefined) {
    const barRatio = Math.max(0, Math.min(1, value));
    return (
      <div className="h-1.5 overflow-hidden rounded-full bg-line">
        <div
          className={`h-full rounded-full transition-all ${barRatio >= 0.9 ? 'bg-rose-500' : 'bg-emerald-flow'}`}
          style={{ width: `${Math.max(4, barRatio * 100)}%` }}
        />
      </div>
    );
  }
  const unlimited = limit < 0;
  const ratio = unlimited ? 0 : Math.min(1, limit === 0 ? 1 : used / limit);
  const critical = !unlimited && ratio >= 0.9;
  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-xs">
        <span className="text-ink-soft">{label}</span>
        <span className={`font-semibold ${critical ? 'text-rose-600' : 'text-ink'}`}>
          {used} / {unlimited ? '∞' : limit}
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-line">
        <div
          className={`h-full rounded-full transition-all ${critical ? 'bg-rose-500' : 'bg-emerald-flow'}`}
          style={{ width: unlimited ? '12%' : `${Math.max(4, ratio * 100)}%` }}
        />
      </div>
    </div>
  );
}

export function Tabs<T extends string>({
  tabs,
  active,
  onChange,
}: {
  tabs: { id: T; label: string }[];
  active: T;
  onChange: (id: T) => void;
}) {
  return (
    <div className="pf-scroll flex gap-1 overflow-x-auto rounded-xl bg-white p-1 ring-1 ring-line">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          onClick={() => onChange(tab.id)}
          className={`shrink-0 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
            active === tab.id ? 'bg-night-900 text-white' : 'text-ink-soft hover:bg-mist hover:text-ink'
          }`}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}
