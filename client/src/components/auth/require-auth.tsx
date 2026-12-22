import { Navigate, Outlet, useLocation } from 'react-router'
import { Spinner } from '@/components/ui/spinner'
import { isMfaPending, isSignedOut, useMe } from '@/lib/auth'

export function FullPageSpinner() {
  return (
    <div className="flex min-h-svh items-center justify-center">
      <Spinner className="size-6 text-primary" />
    </div>
  )
}

/** Guards the signed-in area: signed-out users go to sign-in, and come back here afterwards. */
export function RequireAuth() {
  const me = useMe()
  const location = useLocation()

  if (me.isPending) return <FullPageSpinner />

  const redirect = encodeURIComponent(location.pathname + location.search)
  if (isSignedOut(me.error)) return <Navigate to={`/login?redirect=${redirect}`} replace />
  if (isMfaPending(me.error)) return <Navigate to={`/login/verify?redirect=${redirect}`} replace />
  // A failed background refetch (network blip) keeps the page working with the user already loaded.
  if (me.error && !me.data) throw me.error

  return <Outlet />
}
