import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export function Chip({
  active,
  disabled,
  onClick,
  children,
  className,
  title,
}: {
  active?: boolean
  disabled?: boolean
  onClick?: () => void
  children: ReactNode
  className?: string
  title?: string
}) {
  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-sm transition-colors',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-felt focus-visible:ring-offset-1',
        active ? 'border-felt bg-felt-soft text-felt font-bold' : 'border-line bg-white text-ink hover:bg-wash',
        disabled && 'cursor-not-allowed opacity-40 hover:bg-white',
        className,
      )}
    >
      {children}
    </button>
  )
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T
  options: { value: T; label: string; disabled?: boolean }[]
  onChange: (v: T) => void
}) {
  return (
    <div className="inline-flex rounded-md bg-wash p-1" role="radiogroup">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          disabled={o.disabled}
          onClick={() => onChange(o.value)}
          className={cn(
            'h-8 rounded px-4 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-felt',
            value === o.value ? 'bg-white font-bold text-ink shadow-[0_1px_2px_rgba(43,42,39,0.12)]' : 'text-sub hover:text-ink',
            'disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:text-sub',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="space-y-2">
      <div className="flex items-baseline gap-3">
        <h3 className="text-sm font-bold text-ink">{label}</h3>
        {hint && <p className="text-xs text-sub">{hint}</p>}
      </div>
      {children}
    </div>
  )
}

export const fmt = (n: number) => n.toLocaleString('ja-JP')
export const signed = (n: number) => (n > 0 ? `+${fmt(n)}` : n < 0 ? `−${fmt(-n)}` : '±0')
