import { createBrowserRouter } from 'react-router'
import { AppLayout } from '@/components/layout/app-layout'
import { RouteError } from '@/components/route-error'
import NotFoundPage from '@/pages/not-found'

/** Each page is its own chunk: `lazy` loads it on first visit. */
const page = (load: () => Promise<{ default: React.ComponentType }>) => async () => ({ Component: (await load()).default })

export const router = createBrowserRouter([
  {
    // Outermost boundary: anything the shell itself throws gets a full-page error.
    errorElement: <RouteError fullPage />,
    children: [
      {
        element: <AppLayout />,
        children: [
          {
            // Page errors render inside the shell, so the sidebar stays usable.
            errorElement: <RouteError />,
            children: [{ index: true, lazy: page(() => import('@/pages/dashboard')) }],
          },
        ],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
])
