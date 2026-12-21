import { ArrowLeftIcon, HomeIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { Button } from '@/components/ui/button'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty'

export default function NotFoundPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()

  return (
    <main className="flex min-h-svh items-center justify-center p-6">
      <Empty>
        <EmptyHeader>
          <p className="text-7xl font-semibold tracking-tight text-primary tabular-nums sm:text-8xl">{t('notFound.code')}</p>
          <EmptyTitle className="text-xl">{t('notFound.title')}</EmptyTitle>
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
    </main>
  )
}
