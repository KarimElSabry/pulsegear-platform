export default function NewsTicker({ label, text, rtl = false }: { label: string; text: string; rtl?: boolean }) {
  // every line typed in the admin box is its own news item
  const items = text.split('\n').map((t) => t.trim()).filter(Boolean)
  const length = items.reduce((n, t) => n + t.length + 10, 0) || 10
  // Each half of the strip must be wider than any screen, so a short text is repeated. The strip moves exactly one half, then starts again without a jump.
  const copies = Math.ceil(400 / length)
  const seconds = Math.round(copies * length * 0.12) // same reading speed whatever the length
  const loop = Array.from({ length: copies * 2 }, () => items).flat()
  return (
    <div dir={rtl ? 'rtl' : 'ltr'} lang={rtl ? 'ar' : 'en'} className="flex items-stretch">
      <span className="z-10 flex shrink-0 items-center bg-black px-3 font-bold text-amber-300 sm:px-4">{label}</span>
      <div tabIndex={0} dir="ltr" className="group min-w-0 flex-1 overflow-hidden py-2">
        <div
          className="flex w-max animate-marquee group-hover:[animation-play-state:paused] group-focus:[animation-play-state:paused] group-active:[animation-play-state:paused] motion-reduce:w-auto motion-reduce:flex-col motion-reduce:animate-none"
          style={{ animationDuration: `${seconds}s`, animationDirection: rtl ? 'reverse' : 'normal' }}
        >
          {loop.map((item, i) => (
            // readers and people with motion turned off get each item once
            <p key={i} dir={rtl ? 'rtl' : 'ltr'} aria-hidden={i >= items.length} className={`flex shrink-0 items-center gap-8 whitespace-nowrap ps-8 ${i >= items.length ? 'motion-reduce:hidden' : 'motion-reduce:shrink motion-reduce:whitespace-normal motion-reduce:px-3'}`}>
              <span>{item}</span>
              <span aria-hidden className="text-xs text-black/50 motion-reduce:hidden">◆</span>
            </p>
          ))}
        </div>
      </div>
    </div>
  )
}
