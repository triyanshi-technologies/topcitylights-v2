import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import i18n from '@/i18n'
import { ApiError, errorMessage } from '@/lib/api'
import { isMfaPending, isSignedOut } from '@/lib/auth'

declare module '@tanstack/react-query' {
  interface Register {
    /** Set when a mutation shows its own error (e.g. inline on a form). */
    mutationMeta: { skipErrorToast?: boolean }
  }
}

/** 4xx won't change on retry; only network and server errors are retried. */
const isClientError = (e: unknown) => e instanceof ApiError && e.status >= 400 && e.status < 500
const isSessionLost = (e: unknown) => isSignedOut(e) || isMfaPending(e)

/**
 * Session ended (expired, signed out elsewhere, disabled): re-check /me. RequireAuth then sends
 * the user to sign-in, and back to this page afterwards.
 */
function onSessionLost() {
  void queryClient.invalidateQueries({ queryKey: ['me'] })
}

/**
 * The global API error handler:
 * - mutations toast their error unless `meta.skipErrorToast`;
 * - queries toast only when a background refetch fails (the page already shows the data);
 *   a first-load failure is shown by the page itself, in place of the content;
 * - a lost session, from any request, sends the user to sign-in.
 */
export const queryClient: QueryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: (error, query) => {
      if (isSessionLost(error)) {
        if (query.queryKey[0] !== 'me') onSessionLost()
        return
      }
      if (query.state.data !== undefined) toast.error(errorMessage(error))
    },
  }),
  mutationCache: new MutationCache({
    onError: (error, _vars, _ctx, mutation) => {
      if (mutation.meta?.skipErrorToast) return
      if (isSessionLost(error)) {
        toast.error(i18n.t('errors.UNAUTHENTICATED'))
        onSessionLost()
        return
      }
      toast.error(errorMessage(error))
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
