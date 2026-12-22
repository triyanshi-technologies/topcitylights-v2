import { useInfiniteQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'

/**
 * A cursor-paged list (keyset on the server): pages load one after another with "Load more".
 * `path` already carries its filters; the cursor is appended.
 */
export function usePaged<T>(queryKey: readonly unknown[], path: string, enabled = true) {
  const query = useInfiniteQuery({
    queryKey: [...queryKey, path],
    queryFn: ({ pageParam, signal }) =>
      api.page<T>(pageParam ? `${path}${path.includes('?') ? '&' : '?'}cursor=${encodeURIComponent(pageParam)}` : path, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    enabled,
  })
  return { ...query, items: query.data?.pages.flatMap((p) => p.items) ?? [] }
}
