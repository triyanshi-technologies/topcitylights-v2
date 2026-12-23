import { ArrowLeftIcon, HomeIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { Button } from '@/components/ui/button'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty'
import { cn } from '@/lib/utils'

/** `inShell` when it takes the place of a page: the app shell has the page's <main> already. */
export default function NotFoundPage({ inShell = false }: { inShell?: boolean }) {
  const Box = inShell ? 'div' : 'main'
  const { t } = useTranslation()
  const navigate = useNavigate()

  return (
    <Box className={cn('flex items-center justify-center p-6', inShell ? 'flex-1' : 'min-h-svh')}>
      <Empty>
        <EmptyHeader>
          <p className="text-7xl font-semibold tracking-tight text-primary tabular-nums sm:text-8xl">{t('notFound.code')}</p>
          <EmptyTitle className="text-xl">
            <h1>{t('notFound.title')}</h1>
          </EmptyTitle>
          <EmptyDescription>{t('notFound.description')}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent className="flex-row flex-wrap justify-center">
          <Button variant="outline" onClick={() => navigate(-1)}>
            <ArrowLeftIcon data-icon="inline-start" />
            {t('common.goBack')}
          </Button>
          <Button asChild>
            <Link to="/">
              <HomeIcon data-icon="inline-start" />
              {t('common.home')}
            </Link>
          </Button>
        </EmptyContent>
      </Empty>
    </Box>
  )
}
