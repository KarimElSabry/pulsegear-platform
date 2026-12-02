// src/lib/euro-price.ts
// What was typed in a euro price box (pure, safe for the browser and the server).

/**
 * Absent field = leave it alone (undefined); empty = clear it (null); a number above 0 = the value (2 decimals);
 * anything else is an error, so a typo never wipes a saved price.
 */
export function parseEurInput(raw: unknown): { value: number | null | undefined; error?: string } {
  if (raw === null || raw === undefined) return { value: undefined }
  const text = String(raw).trim().replace(/,/g, '')
  if (text === '') return { value: null }
  const v = Number(text)
  if (!Number.isFinite(v) || v <= 0 || v > 1_000_000) return { value: undefined, error: 'not a valid euro amount' }
  return { value: Math.round(v * 100) / 100 }
}
