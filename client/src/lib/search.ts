/**
 * Search score for picker lists: 1 starts with, 0.5 contains, 0 no match. Nothing fuzzy: cmdk's
 * default scoring ranked "British Indian Ocean Territory" and Iceland above India for "indi".
 */
export function matchScore(search: string, label: string, keywords: string[] = []) {
  const q = search.trim().toLowerCase()
  if (!q) return 1
  const texts = [label, ...keywords].map((t) => t.toLowerCase())
  if (texts.some((t) => t.startsWith(q))) return 1
  if (texts.some((t) => t.includes(q))) return 0.5
  return 0
}
