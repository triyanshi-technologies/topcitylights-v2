import { createBrowserRouter, redirect, type LoaderFunctionArgs } from 'react-router'
import { FullPageSpinner, RequireAuth } from '@/components/auth/require-auth'
import { AppLayout } from '@/components/layout/app-layout'
import { AuthLayout } from '@/components/layout/auth-layout'
import { RouteError } from '@/components/route-error'
import { meQuery } from '@/lib/auth'
import { queryClient } from '@/lib/query-client'
import { safeRedirect } from '@/lib/user'
import NotFoundPage from '@/pages/not-found'

// Asked as the app starts, alongside the first page's chunk instead of after it.
const session = queryClient.prefetchQuery(meQuery)

const dashboard = () => import('@/pages/dashboard')

/** Someone already signed in goes straight on, without seeing the sign-in form. */
async function skipLogin({ request }: LoaderFunctionArgs) {
  // Where nearly every sign-in leads: ready by the time it is needed. A failure shows when the page itself loads.
  dashboard().catch(() => {})
  await session
  const me = queryClient.getQueryState(meQuery.queryKey)
  return me?.data && !me.error ? redirect(safeRedirect(new URL(request.url).searchParams.get('redirect'))) : null
}

/** Each page is its own chunk: `lazy` loads it on first visit. */
const page = (load: () => Promise<{ default: React.ComponentType }>) => async () => ({ Component: (await load()).default })

export const router = createBrowserRouter([
  {
    // Outermost boundary: anything a layout throws gets a full-page error.
    errorElement: <RouteError fullPage />,
    // Shown while the first page's lazy chunk loads.
    hydrateFallbackElement: <FullPageSpinner />,
    children: [
      // Public. Paths are fixed by the server's emails: /reset-password, /accept-invite.
      {
        element: <AuthLayout />,
        children: [
          { path: 'login', loader: skipLogin, lazy: page(() => import('@/pages/auth/login')) },
          { path: 'login/verify', lazy: page(() => import('@/pages/auth/verify')) },
          { path: 'forgot-password', lazy: page(() => import('@/pages/auth/forgot-password')) },
          { path: 'reset-password', lazy: page(() => import('@/pages/auth/reset-password')) },
          { path: 'accept-invite', lazy: page(() => import('@/pages/auth/accept-invite')) },
        ],
      },
      // Signed in.
      {
        element: <RequireAuth />,
        children: [
          {
            element: <AppLayout />,
            children: [
              {
                // Page errors render inside the shell, so the menu stays usable.
                errorElement: <RouteError />,
                children: [
                  { index: true, lazy: page(dashboard) },
                  { path: 'profile', lazy: page(() => import('@/pages/profile')) },
                  { path: 'customers', lazy: page(() => import('@/pages/customers')) },
                  { path: 'customers/:id', lazy: page(() => import('@/pages/customers/customer-page')) },
                  { path: 'reports/:tab?', lazy: page(() => import('@/pages/reports')) },
                  { path: 'mail/:id?', lazy: page(() => import('@/pages/mail')) },
                  { path: 'products', lazy: page(() => import('@/pages/products')) },
                  { path: 'products/:id', lazy: page(() => import('@/pages/products/product-page')) },
                  { path: 'settings/:section?', lazy: page(() => import('@/pages/settings')) },
                  { path: 'team/:section?', lazy: page(() => import('@/pages/team')) },
                  { path: 'audit', lazy: page(() => import('@/pages/audit')) },
                ],
              },
            ],
          },
        ],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
])
