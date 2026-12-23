import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Spinner } from '@/components/ui/spinner'
import { cn } from '@/lib/utils'

/**
 * Create or edit a record: the one look for every record's form. Title and buttons stay in view, the fields scroll.
 * With unsaved changes, a click outside or Escape doesn't throw them away: only Cancel or the cross does.
 */
export function FormDialog({
  title,
  description,
  submitLabel,
  dirty,
  pending,
  disabled,
  onSubmit,
  onClose,
  className,
  children,
}: {
  title: string
  description?: string
  /** Without it there is nothing to save, only Close. */
  submitLabel?: string
  dirty: boolean
  pending: boolean
  disabled?: boolean
  onSubmit: React.FormEventHandler
  onClose: () => void
  /** The width, such as sm:max-w-2xl. */
  className?: string
  children: React.ReactNode
}) {
  const { t } = useTranslation()
  const keep = (e: Event) => dirty && e.preventDefault()
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        className={cn('flex max-h-[calc(100svh-2rem)] flex-col gap-0 overflow-hidden p-0', className)}
        onInteractOutside={keep}
        onEscapeKeyDown={keep}
        {...(!description && { 'aria-describedby': undefined })}
      >
        <form noValidate className="flex min-h-0 flex-1 flex-col" onSubmit={onSubmit}>
          <DialogHeader className="border-b p-4 pr-12">
            <DialogTitle>{title}</DialogTitle>
            {description && <DialogDescription>{description}</DialogDescription>}
          </DialogHeader>
          <div
            className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto p-4 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
            // Nothing to tab to when it can only be read, so the arrow keys need this to scroll it.
            {...(!submitLabel && { tabIndex: 0, role: 'region', 'aria-label': title })}
          >
            {children}
          </div>
          <DialogFooter className="m-0">
            <Button type="button" variant="outline" onClick={onClose}>
              {submitLabel ? t('common.cancel') : t('team.roles.close')}
            </Button>
            {submitLabel && (
              <Button type="submit" disabled={pending || disabled}>
                {pending && <Spinner data-icon="inline-start" />}
                {submitLabel}
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
