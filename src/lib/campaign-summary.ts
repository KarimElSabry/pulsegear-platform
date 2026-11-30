// src/lib/campaign-summary.ts
// Short texts for the top bar and the menu when one OR several campaigns are live.

type Brief = { id: number; name: string; maxPercent: number; endsAt?: string | null }

/** One key for the set of live campaigns: closing the bar hides it until the set changes. */
export function campaignsKey(list: Brief[]): string {
  return list.map((c) => c.id).sort((a, b) => a - b).join(',')
}

/** Text of the top bar: the name for one campaign, "N campaigns live: A, B, C" for several. */
export function barHeadline(list: Brief[]): string {
  if (list.length === 0) return ''
  if (list.length === 1) return list[0].name
  return `${list.length} campaigns live: ${list.map((c) => c.name).join(', ')}`
}

/** The biggest discount across all live campaigns. */
export function bestPercent(list: Brief[]): number {
  return list.reduce((m, c) => Math.max(m, c.maxPercent), 0)
}

/** Menu label: the campaign name for one, plain "HOT DEALS" for several. */
export function menuLabel(list: Brief[]): string | null {
  if (list.length === 0) return null
  if (list.length > 1) return 'HOT DEALS 🔥'
  const n = list[0].name
  return `${(n.length > 24 ? `${n.slice(0, 23)}…` : n).toUpperCase()} 🔥`
}
