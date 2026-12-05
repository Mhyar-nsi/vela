import type { CSSProperties, ReactNode } from 'react';
import { useEffect, useId, useRef, useState } from 'react';
import { Toggle } from 'framework7-react';
import { ChevronLeft, X } from 'lucide-react';

export function IconButton({
  label,
  onClick,
  children,
  disabled = false,
  accent = false,
  small = false,
  testId,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
  disabled?: boolean;
  accent?: boolean;
  small?: boolean;
  testId?: string;
}) {
  return (
    <button
      type="button"
      className={`v-iconbtn ${small ? 'v-iconbtn--sm' : ''} ${accent ? 'v-iconbtn--accent' : ''}`}
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      data-testid={testId}
    >
      {children}
    </button>
  );
}

export function Screen({
  title,
  subtitle,
  onBack,
  actions,
  children,
  flush = false,
  fixed = false,
}: {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  actions?: ReactNode;
  children: ReactNode;
  flush?: boolean;
  /** Full-height content that manages its own scrolling (developer tools). */
  fixed?: boolean;
}) {
  return (
    <div className="v-screen">
      <header className="v-appbar">
        {onBack ? (
          <IconButton label="Back" onClick={onBack}>
            <ChevronLeft size={22} strokeWidth={2.2} />
          </IconButton>
        ) : null}
        <div className="v-appbar-title">
          {title}
          {subtitle ? <span className="v-appbar-sub">{subtitle}</span> : null}
        </div>
        {actions ? <div className="v-appbar-actions">{actions}</div> : null}
      </header>
      {fixed ? (
        <div className="v-screen-body">{children}</div>
      ) : (
        <div className={`v-scroll ${flush ? 'v-scroll--flush' : ''}`}>{children}</div>
      )}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="v-empty">
      <span className="v-empty__icon">{icon}</span>
      <h2 className="v-empty__title">{title}</h2>
      <p className="v-empty__text">{description}</p>
      {action}
    </div>
  );
}

export function SectionLabel({ children }: { children: ReactNode }) {
  return <p className="v-label">{children}</p>;
}

export function Row({
  icon,
  title,
  subtitle,
  after,
  onClick,
  danger = false,
  testId,
  staticRow = false,
}: {
  icon?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  after?: ReactNode;
  onClick?: () => void;
  danger?: boolean;
  testId?: string;
  staticRow?: boolean;
}) {
  const className = `v-row ${danger ? 'v-row--danger' : ''} ${staticRow || !onClick ? 'v-row--static' : ''}`;
  const content = (
    <>
      {icon ? <span className="v-row__icon">{icon}</span> : null}
      <span className="v-row__main">
        <span className="v-row__title">{title}</span>
        {subtitle ? <span className="v-row__sub">{subtitle}</span> : null}
      </span>
      {after ? <span className="v-row__after">{after}</span> : null}
    </>
  );
  if (!onClick || staticRow) {
    return <div className={className}>{content}</div>;
  }
  return (
    <button type="button" className={className} onClick={onClick} data-testid={testId}>
      {content}
    </button>
  );
}

export function ToggleRow({
  title,
  subtitle,
  checked,
  onChange,
  disabled = false,
}: {
  title: string;
  subtitle?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className="v-row v-row--static">
      <span className="v-row__main">
        <span className="v-row__title">{title}</span>
        {subtitle ? <span className="v-row__sub">{subtitle}</span> : null}
      </span>
      <Toggle
        checked={checked}
        disabled={disabled}
        onChange={(event) => {
          const target = event?.target as HTMLInputElement | undefined;
          onChange(target ? target.checked : !checked);
        }}
      />
    </div>
  );
}

export function Choice<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (next: T) => void;
  label: string;
}) {
  return (
    <div className="v-choice" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className={option.value === value ? 'is-active' : ''}
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function Sheet({
  open,
  title,
  subtitle,
  onClose,
  children,
  footer,
  testId,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  testId?: string;
}) {
  const titleId = useId();
  const sheetRef = useRef<HTMLDivElement | null>(null);
  // Keep the sheet mounted for one animation after `open` flips false so it can slide out.
  const [mounted, setMounted] = useState(open);

  useEffect(() => {
    if (open) {
      setMounted(true);
      return;
    }
    if (!mounted) return;
    const timer = window.setTimeout(() => setMounted(false), 160);
    return () => window.clearTimeout(timer);
  }, [open, mounted]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    // Focus the sheet itself, not its first button: autofocusing a row painted a focus ring
    // across the menu on touch devices.
    const timer = window.setTimeout(() => {
      sheetRef.current?.focus({ preventScroll: true });
    }, 60);
    return () => {
      window.removeEventListener('keydown', handleKey);
      window.clearTimeout(timer);
    };
  }, [open, onClose]);

  if (!mounted) return null;
  return (
    <>
      <div
        className={`v-backdrop ${open ? '' : 'v-backdrop--closing'}`}
        onClick={open ? onClose : undefined}
        aria-hidden="true"
      />
      <div
        className={`v-sheet ${open ? '' : 'v-sheet--closing'}`}
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        aria-labelledby={titleId}
        ref={sheetRef}
        data-testid={testId}
      >
        <div className="v-sheet__grabber" />
        <h2 className="v-sheet__title" id={titleId}>
          {title}
        </h2>
        {subtitle ? <p className="v-sheet__sub">{subtitle}</p> : null}
        <div className="v-sheet__body">{children}</div>
        {footer ? <div className="v-sheet__actions">{footer}</div> : null}
      </div>
    </>
  );
}

export function CloseButton({ onClick, label = 'Close' }: { onClick: () => void; label?: string }) {
  return (
    <IconButton label={label} onClick={onClick} small>
      <X size={17} strokeWidth={2.2} />
    </IconButton>
  );
}

export function KeyValue({ rows }: { rows: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="v-kv">
      {rows.map((row) => (
        <div key={row.label} style={{ display: 'contents' }}>
          <dt>{row.label}</dt>
          <dd>{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Note({
  children,
  tone = 'warning',
}: {
  children: ReactNode;
  tone?: 'warning' | 'info';
}) {
  return (
    <div className="v-note" role={tone === 'warning' ? 'note' : undefined}>
      <span className="v-note__icon">{tone === 'warning' ? '!' : 'i'}</span>
      <span>{children}</span>
    </div>
  );
}

export function SelectField<T extends string | number>({
  label,
  value,
  options,
  onChange,
  hint,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (next: T) => void;
  hint?: string;
}) {
  const normalise = (raw: string): T => {
    const match = options.find((option) => String(option.value) === raw);
    return (match?.value ?? options[0]?.value ?? value) as T;
  };
  return (
    <div className="v-row v-row--static" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
      <span className="v-row__title">{label}</span>
      <select
        aria-label={label}
        value={String(value)}
        onChange={(event) => onChange(normalise(event.target.value))}
        style={{
          height: 42,
          borderRadius: 10,
          border: '1px solid var(--v-border)',
          background: 'var(--v-surface)',
          color: 'var(--v-text)',
          padding: '0 10px',
          fontSize: 14,
        }}
      >
        {options.map((option) => (
          <option key={String(option.value)} value={String(option.value)}>
            {option.label}
          </option>
        ))}
      </select>
      {hint ? <span className="v-row__sub">{hint}</span> : null}
    </div>
  );
}

export function ProgressLine({ progress, visible }: { progress: number; visible: boolean }) {
  const style: CSSProperties = {
    width: `${Math.min(100, Math.max(0, progress))}%`,
    opacity: visible ? 1 : 0,
  };
  return <div className="v-progress" style={style} aria-hidden="true" />;
}
