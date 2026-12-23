import { HomeIcon, RotateCwIcon, TriangleAlertIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { isRouteErrorResponse, Link, useRouteError } from 'react-router'
import { Button } from '@/components/ui/button'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { cn } from '@/lib/utils'
import { ApiError, errorMessage } from '@/lib/api'
import NotFoundPage from '@/pages/not-found'

/**
 * Route error boundary. `fullPage` at the root; inside the app shell it replaces only the page,
 * so the sidebar stays usable.
 */
export function RouteError({ fullPage = false }: { fullPage?: boolean }) {
  const error = useRouteError()
  const { t } = useTranslation()

  if ((isRouteErrorResponse(error) && error.status === 404) || (error instanceof ApiError && error.status === 404)) {
    return <NotFoundPage inShell={!fullPage} />
  }
  if (import.meta.env.DEV) console.error(error)

  const requestId = error instanceof ApiError ? error.requestId : undefined

  const Box = fullPage ? 'main' : 'div'
  return (
    <Box className={cn('flex items-center justify-center p-6', fullPage ? 'min-h-svh' : 'flex-1')}>
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <TriangleAlertIcon />
          </EmptyMedia>
          <EmptyTitle>
            <h1>{t('errorPage.title')}</h1>
          </EmptyTitle>
          <EmptyDescription>{error instanceof ApiError ? errorMessage(error) : t('errorPage.description')}</EmptyDescription>
          {import.meta.env.DEV && error instanceof Error && (
            <pre className="mt-2 max-w-full overflow-auto rounded-md bg-muted p-3 text-left text-xs whitespace-pre-wrap text-muted-foreground">
              {error.message}
            </pre>
          )}
          {requestId && <p className="text-xs text-muted-foreground">{t('errorPage.reference', { id: requestId })}</p>}
        </EmptyHeader>
        <EmptyContent className="flex-row flex-wrap justify-center">
          <Button variant="outline" onClick={() => window.location.reload()}>
            <RotateCwIcon data-icon="inline-start" />
            {t('common.tryAgain')}
          </Button>
          <Button asChild>
            {/* reloadDocument: a full load clears whatever state broke the page */}
            <Link to="/" reloadDocument>
              <HomeIcon data-icon="inline-start" />
              {t('common.home')}
            </Link>
          </Button>
        </EmptyContent>
      </Empty>
    </Box>
  )
}
