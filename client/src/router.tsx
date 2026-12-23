import { createBrowserRouter } from 'react-router'
import { FullPageSpinner, RequireAuth } from '@/components/auth/require-auth'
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
    // Shown while the first page's lazy chunk loads.
    hydrateFallbackElement: <FullPageSpinner />,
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
                children: [
                  { index: true, lazy: page(() => import('@/pages/dashboard')) },
                  { path: 'profile', lazy: page(() => import('@/pages/profile')) },
                  { path: 'customers', lazy: page(() => import('@/pages/customers')) },
                  { path: 'customers/new', lazy: page(() => import('@/pages/customers/customer-form')) },
                  { path: 'customers/:id', lazy: page(() => import('@/pages/customers/customer-page')) },
                  { path: 'customers/:id/edit', lazy: page(() => import('@/pages/customers/customer-form')) },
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
