import { createBrowserRouter } from 'react-router'
import { RequireAuth } from '@/components/auth/require-auth'
import { AppLayout } from '@/components/layout/app-layout'
import { AuthLayout } from '@/components/layout/auth-layout'
import { RouteError } from '@/components/route-error'
import NotFoundPage from '@/pages/not-found'

/** Each page is its own chunk: `lazy` loads it on first visit. */
const page = (load: () => Promise<{ default: React.ComponentType }>) => async () => ({ Component: (await load()).default })

export const router = createBrowserRouter([
  {
    // Outermost boundary: anything a layout throws gets a full-page error.
    errorElement: <RouteError fullPage />,
    children: [
      // Public. Paths are fixed by the server's emails: /reset-password, /accept-invite.
      {
        element: <AuthLayout />,
        children: [
          { path: 'login', lazy: page(() => import('@/pages/auth/login')) },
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
                children: [{ index: true, lazy: page(() => import('@/pages/dashboard')) }],
              },
            ],
          },
        ],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
])
