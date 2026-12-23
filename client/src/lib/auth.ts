import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import type { LoginEvent } from '@/lib/account'
import { api, ApiError } from '@/lib/api'

/** Mirrors PERMISSION_GROUPS in server/src/rbac/permissions.ts. */
export type Permission =
  | 'customer.read'
  | 'customer.create'
  | 'customer.update'
  | 'customer.delete'
  | 'customer.transfer'
  | 'customer.import'
  | 'customer.export'
  | 'mail.send'
  | 'mail.read_others'
  | 'mail.settings.manage'
  | 'product.manage'
  | 'user.manage'
  | 'role.manage'
  | 'settings.manage'
  | 'audit.view'

export interface Me {
  id: string
  email: string
  name: string | null
  phone: string | null
  avatarUrl: string | null
  role: { id: string; name: string; dataScope: 'OWN' | 'ALL' }
  permissions: Permission[]
  mfaEnabled: boolean
  /** The previous completed sign-in; null on the first one. */
  lastLogin: LoginEvent | null
}

export const ME_KEY = ['me'] as const

/**
 * The signed-in user. 401 UNAUTHENTICATED when signed out, 401 MFA_REQUIRED while the second factor is pending.
 * "Signed out" is an answer too: the next page to ask reuses it. Every sign-in removes the query, so it is asked again.
 */
export const meQuery = queryOptions({ queryKey: ME_KEY, queryFn: ({ signal }) => api.get<Me>('/me', signal), retryOnMount: false })

export function useMe() {
  return useQuery(meQuery)
}

/** Inside the signed-in area (below RequireAuth) the user is always loaded. */
export function useCurrentUser(): Me {
  const { data } = useMe()
  if (!data) throw new Error('useCurrentUser used outside RequireAuth')
  return data
}

export function useCan() {
  const { permissions } = useCurrentUser()
  return (permission: Permission) => permissions.includes(permission)
}

export function useSignOut() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  return useMutation({
    mutationFn: () => api.post('/auth/logout'),
    meta: { skipErrorToast: true }, // an already-expired session is still a sign-out
    onSettled: () => {
      queryClient.clear() // nothing of this user stays in memory
      void navigate('/login', { replace: true })
    },
  })
}

/** No session (never signed in, expired, revoked). The API answers 401 with several codes for this. */
export const isSignedOut = (e: unknown) => e instanceof ApiError && e.status === 401 && e.code !== 'MFA_REQUIRED'
/** Password accepted, second factor still to come. */
export const isMfaPending = (e: unknown) => e instanceof ApiError && e.code === 'MFA_REQUIRED'
