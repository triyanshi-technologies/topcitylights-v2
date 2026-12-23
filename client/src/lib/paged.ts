import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { api } from '@/lib/api'

/** What PageNav needs to know about a list. */
export interface Paging {
  page: number
  pages: number
  limit: number
  total: number
  setPage: (page: number) => void
  setLimit: (limit: number) => void
}

export const PAGE_SIZES = [10, 25, 50, 100]

/**
 * A list in numbered pages. `path` already carries its filters; another path starts at page 1.
 * With `inUrl` the page and rows per page are `?page=` and `?size=` in the address bar, so whoever changes a filter there removes it.
 */
export function usePaged<T>(
  queryKey: readonly unknown[],
  path: string,
  { limit: usual = 25, enabled = true, inUrl = false }: { limit?: number; enabled?: boolean; inUrl?: boolean } = {},
) {
  const [params, setParams] = useSearchParams()
  const [local, setLocal] = useState({ path, page: 1 })
  const [localLimit, setLocalLimit] = useState(usual)
  const limit = inUrl ? (PAGE_SIZES.find((s) => s === Number(params.get('size'))) ?? usual) : localLimit
  const asked = inUrl ? Math.max(1, Math.trunc(Number(params.get('page'))) || 1) : local.path === path ? local.page : 1

  const setPage = (n: number) => {
    if (!inUrl) return setLocal({ path, page: n })
    setParams((prev) => {
      const next = new URLSearchParams(prev)
      if (n > 1) next.set('page', String(n))
      else next.delete('page')
      return next
    })
    window.scrollTo({ top: 0 })
  }

  /** The first row on screen stays on screen. */
  const setLimit = (size: number) => {
    const next = Math.floor(((page - 1) * limit) / size) + 1
    if (!inUrl) {
      setLocalLimit(size)
      return setLocal({ path, page: next })
    }
    setParams((prev) => {
      const p = new URLSearchParams(prev)
      if (size === usual) p.delete('size')
      else p.set('size', String(size))
      if (next > 1) p.set('page', String(next))
      else p.delete('page')
      return p
    })
  }

  const query = useQuery({
    queryKey: [...queryKey, path, { limit, page: asked }],
    queryFn: async ({ signal }) => {
      const get = async (page: number) => ({
        page,
        ...(await api.page<T>(`${path}${path.includes('?') ? '&' : '?'}limit=${limit}&page=${page}`, signal)),
      })
      const result = await get(asked)
      // The last row of the last page was deleted, or the link is old: show the page that is now the last.
      const last = Math.max(1, Math.ceil((result.total ?? 0) / limit))
      return !result.items.length && asked > last ? get(last) : result
    },
    enabled,
    // Turning a page keeps the old rows until the new ones are here; another list starts empty.
    placeholderData: (prev, prevQuery) => (prevQuery?.queryKey.at(-2) === path ? prev : undefined),
  })
  const total = query.data?.total ?? query.data?.items.length ?? 0
  const page = query.isPlaceholderData ? asked : (query.data?.page ?? asked)
  return { ...query, items: query.data?.items ?? [], page, pages: Math.max(1, Math.ceil(total / limit)), limit, total, setPage, setLimit }
}
