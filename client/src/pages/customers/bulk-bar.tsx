import type { ParseKeys } from 'i18next'
import { ArrowRightLeftIcon, Trash2Icon, XIcon, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Combobox } from '@/components/combobox'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldLabel } from '@/components/ui/field'
import { Spinner } from '@/components/ui/spinner'
import { useActiveUsers, useBulkAction, type BulkAction } from '@/lib/customers'

const ACTIONS: Record<
  BulkAction,
  { icon: LucideIcon; label: ParseKeys; title: ParseKeys; description: ParseKeys; done: ParseKeys; destructive?: boolean }
> = {
  transfer: {
    icon: ArrowRightLeftIcon,
    label: 'customers.bulk.transfer',
    title: 'customers.bulk.transferTitle',
    description: 'customers.bulk.transferDescription',
    done: 'customers.bulk.transferred',
  },
  delete: {
    icon: Trash2Icon,
    label: 'customers.bulk.delete',
    title: 'customers.bulk.deleteTitle',
    description: 'customers.bulk.deleteDescription',
    done: 'customers.bulk.deleted',
    destructive: true,
  },
}

/** Shown while rows are selected: the actions this user has. */
export function BulkBar({ ids, actions, onDone }: { ids: string[]; actions: BulkAction[]; onDone: () => void }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState<BulkAction | null>(null)

  return (
    <div className="sticky top-(--header-height) z-10 mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-primary/30 bg-primary-bg px-3 py-2">
      <span className="text-sm font-medium text-primary">{t('customers.bulk.selected', { count: ids.length })}</span>
      <div className="flex flex-wrap gap-2 sm:ml-2">
        {actions.map((a) => {
          const { icon: Icon, label, destructive } = ACTIONS[a]
          return (
            <Button key={a} size="sm" variant={destructive ? 'destructive' : 'outline'} onClick={() => setOpen(a)}>
              <Icon data-icon="inline-start" />
              {t(label)}
            </Button>
          )
        })}
      </div>
      <Button size="sm" variant="ghost" className="ml-auto" onClick={onDone}>
        <XIcon data-icon="inline-start" />
        {t('customers.bulk.clear')}
      </Button>
      {open && <CustomerActionDialog action={open} ids={ids} onClose={() => setOpen(null)} onDone={onDone} />}
    </div>
  )
}

/** Transfer or delete one or more customers, after confirming. Also used on the customer page. */
export function CustomerActionDialog({
  action,
  ids,
  onClose,
  onDone,
}: {
  action: BulkAction
  ids: string[]
  onClose: () => void
  onDone: () => void
}) {
  const { t } = useTranslation()
  const [ownerId, setOwnerId] = useState<string>()
  const users = useActiveUsers(action === 'transfer')
  const bulk = useBulkAction()
  const a = ACTIONS[action]

  const run = () =>
    bulk.mutate(
      { action, ids, ownerId },
      {
        onSuccess: ({ done, skipped }) => {
          toast.success(t(a.done, { count: done }), {
            // Out of the user's scope, or deleted by someone else meanwhile.
            description: skipped ? t('customers.bulk.skipped', { count: skipped }) : undefined,
          })
          onClose()
          onDone()
        },
      },
    )

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t(a.title, { count: ids.length })}</DialogTitle>
          <DialogDescription>{t(a.description, { count: ids.length })}</DialogDescription>
        </DialogHeader>
        {action === 'transfer' && (
          <Field>
            <FieldLabel htmlFor="bulk-owner">{t('customers.bulk.newOwner')}</FieldLabel>
            <Combobox
              id="bulk-owner"
              options={(users.data ?? []).map((u) => ({ value: u.id, label: u.name || u.email, keywords: [u.email] }))}
              value={ownerId}
              onChange={setOwnerId}
              placeholder={t('customers.bulk.chooseOwner')}
              disabled={users.isPending}
            />
          </Field>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            variant={a.destructive ? 'destructive' : 'default'}
            disabled={bulk.isPending || (action === 'transfer' && !ownerId)}
            onClick={run}
          >
            {bulk.isPending && <Spinner data-icon="inline-start" />}
            {t(a.label)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
