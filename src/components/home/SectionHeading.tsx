// src/components/home/SectionHeading.tsx
import Link from 'next/link'

export default function SectionHeading({
  eyebrow,
  title,
  sub,
  action,
  align = 'left',
}: {
  eyebrow?: string
  title: string
  sub?: string
  action?: { label: string; href: string }
  align?: 'left' | 'center'
}) {
  const center = align === 'center'
  return (
    <div
      className={
        center
          ? 'mb-10 flex flex-col items-center gap-4 text-center'
          : 'mb-10 flex flex-col gap-4 md:flex-row md:items-end md:justify-between'
      }
    >
      <div className={`flex flex-col gap-2 ${center ? 'items-center' : ''}`}>
        {eyebrow && <span className="eyebrow">{eyebrow}</span>}
        <h2 className="text-3xl font-black leading-[1.05] tracking-tight text-white md:text-4xl">
          {title}
        </h2>
        {sub && <p className="max-w-xl text-sm leading-relaxed text-muted md:text-base">{sub}</p>}
      </div>
      {action && (
        <Link
          href={action.href}
          className="text-sm font-semibold text-muted-strong underline decoration-line-strong underline-offset-4 transition-colors hover:text-white hover:decoration-white"
        >
          {action.label}
        </Link>
      )}
    </div>
  )
}

export function ArrowIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className} aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  )
}
