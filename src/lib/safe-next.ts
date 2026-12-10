// src/lib/safe-next.ts
// After login we may send people back where they came from. Only a path on this same site is allowed:
// it must start with a single "/", never "//" or "/\" (those can point to another website), and have no control characters.

export function safeNext(raw: string | null | undefined, fallback = '/account'): string {
  if (!raw || raw.length > 300) return fallback
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\')) return fallback
  if (/[\u0000-\u001f\\]/.test(raw)) return fallback
  return raw
}
