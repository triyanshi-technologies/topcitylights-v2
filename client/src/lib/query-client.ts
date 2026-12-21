import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ApiError, errorMessage } from '@/lib/api'

declare module '@tanstack/react-query' {
  interface Register {
    /** Set when a mutation shows its own error (e.g. inline on a form field). */
    mutationMeta: { skipErrorToast?: boolean }
  }
}

/** 4xx won't change on retry; only network and server errors are retried. */
const isClientError = (e: unknown) => e instanceof ApiError && e.status >= 400 && e.status < 500

/**
 * The global API error handler:
 * - mutations toast their error unless `meta.skipErrorToast`;
 * - queries toast only when a background refetch fails (the page already shows the data).
 *   A first-load failure is shown by the page itself, in place of the content.
 */
export const queryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: (error, query) => {
      if (query.state.data !== undefined) toast.error(errorMessage(error))
    },
  }),
  mutationCache: new MutationCache({
    onError: (error, _vars, _ctx, mutation) => {
      if (!mutation.meta?.skipErrorToast) toast.error(errorMessage(error))
    },
  }),
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: (count, error) => !isClientError(error) && count < 2,
    },
    mutations: { retry: false },
  },
})
