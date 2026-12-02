import { useId, type ReactNode } from 'react';

import { goBack } from '../router';
import { Icon, type IconName } from './Icon';

// ───────────────────────────── Página ─────────────────────────────

interface PageProps {
  children: ReactNode;
  /** Título en la barra superior (con botón de volver). Sin título: cabecera libre. */
  title?: string;
  back?: boolean;
  /** Botón fijo al pie (p. ej. "Guardar"). */
  footer?: ReactNode;
  /** Deja espacio para la barra de pestañas. */
  withTabBar?: boolean;
}

export function Page({ children, title, back = true, footer, withTabBar = false }: PageProps) {
  return (
    <div className="flex min-h-dvh flex-col bg-bg">
      {title ? (
        <header className="pt-safe sticky top-0 z-20 border-b border-line/60 bg-bg/90 backdrop-blur">
          <div className="flex h-12 items-center gap-2 px-3">
            {back ? (
              <button type="button" onClick={() => goBack()} className="tap -ml-1 p-2 text-ink" aria-label="Volver">
                <Icon name="back" />
              </button>
            ) : null}
            <h1 className="truncate text-base font-semibold text-ink">{title}</h1>
          </div>
        </header>
      ) : (
        <div className="pt-safe" />
      )}
      <main className={`mx-auto flex w-full max-w-xl flex-1 flex-col gap-4 px-5 pt-3 ${footer ? 'pb-32' : withTabBar ? 'pb-28' : 'pb-10'}`}>
        {children}
      </main>
      {footer ? (
        <div className="pb-safe fixed inset-x-0 bottom-0 z-20 border-t border-line bg-bg/95 backdrop-blur">
          <div className="mx-auto flex max-w-xl flex-col gap-2 px-5 pt-3">{footer}</div>
        </div>
      ) : null}
    </div>
  );
}

// ───────────────────────────── Botón ─────────────────────────────

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

const VARIANT: Record<Variant, string> = {
  primary: 'bg-accent text-accent-ink',
  secondary: 'bg-elevated border border-line text-ink',
  ghost: 'bg-transparent text-accent',
  danger: 'bg-transparent border border-danger text-danger',
};

interface ButtonProps {
  label: string;
  onClick: () => void;
  variant?: Variant;
  disabled?: boolean;
  loading?: boolean;
  icon?: IconName;
  compact?: boolean;
  className?: string;
}

export function Button({ label, onClick, variant = 'primary', disabled, loading, icon, compact, className = '' }: ButtonProps) {
  const inactive = disabled || loading;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={inactive}
      aria-busy={loading || undefined}
      className={`tap flex items-center justify-center gap-2 rounded-xl font-semibold ${compact ? 'px-3 py-2 text-sm' : 'w-full px-5 py-3.5 text-base'} ${VARIANT[variant]} ${inactive ? 'opacity-40' : 'active:opacity-80'} ${className}`}
    >
      {loading ? <Spinner small /> : icon ? <Icon name={icon} size={compact ? 16 : 20} /> : null}
      <span>{label}</span>
    </button>
  );
}

// ───────────────────────────── Contenedores ─────────────────────────────

export function Card({ title, right, children }: { title?: string; right?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-4">
      {title || right ? (
        <div className="flex items-center justify-between gap-3">
          {title ? <h2 className="text-base font-semibold text-ink">{title}</h2> : <span />}
          {right}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export function Chip({ label, selected = false, onClick }: { label: string; selected?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={`tap rounded-full border px-4 py-2 text-sm font-medium active:opacity-80 ${selected ? 'border-accent bg-accent text-accent-ink' : 'border-line bg-elevated text-ink'}`}
    >
      {label}
    </button>
  );
}

interface OptionCardProps {
  title: string;
  description?: string;
  selected: boolean;
  onClick: () => void;
  icon?: IconName;
}

export function OptionCard({ title, description, selected, onClick, icon }: OptionCardProps) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onClick}
      className={`tap flex w-full items-center gap-3 rounded-2xl border p-4 text-left active:opacity-80 ${selected ? 'border-accent bg-elevated' : 'border-line bg-card'}`}
    >
      {icon ? <Icon name={icon} className={selected ? 'text-accent' : 'text-muted'} /> : null}
      <span className="flex flex-1 flex-col gap-0.5">
        <span className="text-base font-semibold text-ink">{title}</span>
        {description ? <span className="text-sm text-muted">{description}</span> : null}
      </span>
      <Icon name={selected ? 'checkCircle' : 'circle'} className={selected ? 'text-accent' : 'text-line'} />
    </button>
  );
}

// ───────────────────────────── Campos ─────────────────────────────

interface NumberFieldProps {
  label: string;
  value: string;
  onChange: (text: string) => void;
  suffix?: string;
  placeholder?: string;
  hint?: string;
  error?: string | null;
  autoFocus?: boolean;
  integer?: boolean;
  onEnter?: () => void;
}

/** Campo numérico que acepta coma o punto decimal y abre el teclado numérico en iPhone. */
export function NumberField({ label, value, onChange, suffix, placeholder, hint, error, autoFocus, integer, onEnter }: NumberFieldProps) {
  const id = useId();
  const sanitize = (text: string) => {
    const allowed = integer ? text.replace(/[^0-9]/g, '') : text.replace(/[^0-9.,]/g, '');
    const parts = allowed.split(/[.,]/);
    return parts.length > 2 ? `${parts[0]}.${parts.slice(1).join('')}` : allowed;
  };
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-muted">{label}</label>
      <div className={`flex items-center rounded-xl border bg-elevated px-4 ${error ? 'border-danger' : 'border-line focus-within:border-accent'}`}>
        <input
          id={id}
          className="min-w-0 flex-1 bg-transparent py-3 text-lg text-ink outline-none placeholder:text-muted"
          value={value}
          onChange={(e) => onChange(sanitize(e.target.value))}
          inputMode={integer ? 'numeric' : 'decimal'}
          enterKeyHint="done"
          placeholder={placeholder}
          autoFocus={autoFocus}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              (e.target as HTMLInputElement).blur();
              onEnter?.();
            }
          }}
          aria-invalid={!!error || undefined}
        />
        {suffix ? <span className="ml-2 text-base text-muted">{suffix}</span> : null}
      </div>
      {error ? <p className="text-xs text-danger">{error}</p> : hint ? <p className="text-xs text-muted">{hint}</p> : null}
    </div>
  );
}

export function TextField({ label, value, onChange, placeholder, autoFocus }: { label: string; value: string; onChange: (t: string) => void; placeholder?: string; autoFocus?: boolean }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-muted">{label}</label>
      <input
        id={id}
        className="rounded-xl border border-line bg-elevated px-4 py-3 text-lg text-ink outline-none placeholder:text-muted focus:border-accent"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoFocus={autoFocus}
        enterKeyHint="done"
      />
    </div>
  );
}

// ───────────────────────────── Estado ─────────────────────────────

export function ProgressBar({ value, color }: { value: number; color: string }) {
  const pct = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-line" role="progressbar" aria-valuenow={Math.round(pct * 100)} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-2 rounded-full transition-[width] duration-300" style={{ width: `${pct * 100}%`, backgroundColor: color }} />
    </div>
  );
}

type Tone = 'info' | 'success' | 'warn' | 'error';
const TONE: Record<Tone, { icon: IconName; color: string }> = {
  info: { icon: 'info', color: 'text-muted' },
  success: { icon: 'checkCircle', color: 'text-accent' },
  warn: { icon: 'alert', color: 'text-warn' },
  error: { icon: 'closeCircle', color: 'text-danger' },
};

export function Notice({ tone = 'info', text }: { tone?: Tone; text: string }) {
  return (
    <div className="flex gap-2 rounded-xl bg-elevated p-3" role={tone === 'error' ? 'alert' : undefined}>
      <Icon name={TONE[tone].icon} size={18} className={`mt-0.5 ${TONE[tone].color}`} />
      <p className="flex-1 text-sm leading-5 text-ink">{text}</p>
    </div>
  );
}

export function Spinner({ small = false }: { small?: boolean }) {
  return (
    <span
      className={`inline-block animate-spin rounded-full border-2 border-current border-t-transparent ${small ? 'h-4 w-4' : 'h-8 w-8 text-accent'}`}
      aria-label="Cargando"
    />
  );
}

export function Loading({ message }: { message?: string }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-bg">
      <Spinner />
      {message ? <p className="text-sm text-muted">{message}</p> : null}
    </div>
  );
}

/** Confirmación nativa (en iPhone se muestra como alerta del sistema). */
export function confirmAction(message: string): boolean {
  return window.confirm(message);
}
