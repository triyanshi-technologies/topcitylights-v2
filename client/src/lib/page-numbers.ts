/** The page numbers to show; 'gap' where some are left out. */
export function pageNumbers(page: number, pages: number): (number | 'gap')[] {
  const shown = Array.from({ length: pages }, (_, i) => i + 1).filter((n) => pages <= 7 || n === 1 || n === pages || Math.abs(n - page) <= 1)
  return shown.flatMap((n, i) => (i > 0 && n - shown[i - 1] > 1 ? ['gap' as const, n] : [n]))
}
