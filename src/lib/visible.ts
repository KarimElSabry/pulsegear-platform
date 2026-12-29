// A hidden product is left out of every list (shop, search, home, emails, the Instagram agent) but its own link still opens and can be bought.
// Filtered here and not in the query, so the site keeps working before the database column exists.
export const visible = <T>(rows: T[] | null | undefined): T[] => (rows ?? []).filter((r) => (r as { hidden?: boolean | null }).hidden !== true)
