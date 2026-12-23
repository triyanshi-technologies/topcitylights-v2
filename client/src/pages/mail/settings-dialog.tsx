import { PencilIcon, PlusIcon, Trash2Icon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { deleteTemplate, saveTemplate, setSignature, useMail, type Template } from '@/lib/mail'

/** The user's own signature and templates. */
export function MailSettingsDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const mail = useMail()
  const [signature, setText] = useState(mail.signature)
  const [editing, setEditing] = useState<Template | null>(null)

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[calc(100svh-2rem)] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('mail.settingsTitle')}</DialogTitle>
          <DialogDescription>{t('mail.settingsDescription')}</DialogDescription>
        </DialogHeader>
        <Tabs defaultValue="signature">
          <TabsList variant="line" className="w-full justify-start">
            <TabsTrigger value="signature" className="flex-none">
              {t('mail.signature')}
            </TabsTrigger>
            <TabsTrigger value="templates" className="flex-none">
              {t('mail.templates')}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="signature" className="pt-3">
            <form
              className="flex flex-col gap-4"
              onSubmit={(e) => {
                e.preventDefault()
                setSignature(signature.trim())
                toast.success(t('mail.signatureSaved'))
              }}
            >
              <Field>
                <FieldLabel htmlFor="mail-signature">{t('mail.signatureHint')}</FieldLabel>
                <Textarea id="mail-signature" rows={6} maxLength={2000} value={signature} onChange={(e) => setText(e.target.value)} />
              </Field>
              <DialogFooter>
                <Button type="submit" disabled={signature.trim() === mail.signature}>
                  {t('common.save')}
                </Button>
              </DialogFooter>
            </form>
          </TabsContent>

          <TabsContent value="templates" className="pt-3">
            {editing ? (
              <form
                className="flex flex-col gap-4"
                onSubmit={(e) => {
                  e.preventDefault()
                  saveTemplate({ ...editing, name: editing.name.trim() })
                  setEditing(null)
                  toast.success(t('mail.templateSaved'))
                }}
              >
                <Field>
                  <FieldLabel htmlFor="template-name">{t('mail.templateName')}</FieldLabel>
                  <Input id="template-name" maxLength={100} value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
                </Field>
                <Field>
                  <FieldLabel htmlFor="template-body">{t('mail.message')}</FieldLabel>
                  <Textarea id="template-body" rows={8} value={editing.body} onChange={(e) => setEditing({ ...editing, body: e.target.value })} />
                </Field>
                <DialogFooter>
                  <Button type="button" variant="outline" onClick={() => setEditing(null)}>
                    {t('common.cancel')}
                  </Button>
                  <Button type="submit" disabled={!editing.name.trim() || !editing.body.trim()}>
                    {t('common.save')}
                  </Button>
                </DialogFooter>
              </form>
            ) : (
              <div className="flex flex-col gap-3">
                <ul className="flex flex-col divide-y">
                  {mail.templates.map((x) => (
                    <li key={x.id} className="flex items-center gap-1 py-2">
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate font-medium">{x.name}</span>
                        <span className="truncate text-xs text-muted-foreground">{x.body.replace(/\s+/g, ' ')}</span>
                      </span>
                      <Button variant="ghost" size="icon-sm" aria-label={`${t('common.edit')}: ${x.name}`} title={t('common.edit')} onClick={() => setEditing(x)}>
                        <PencilIcon />
                      </Button>
                      <Button variant="ghost" size="icon-sm" aria-label={`${t('common.delete')}: ${x.name}`} title={t('common.delete')} onClick={() => deleteTemplate(x.id)}>
                        <Trash2Icon />
                      </Button>
                    </li>
                  ))}
                  {!mail.templates.length && <li className="py-4 text-sm text-muted-foreground">{t('common.emptyTitle')}</li>}
                </ul>
                <Button variant="outline" className="self-start" onClick={() => setEditing({ id: crypto.randomUUID(), name: '', body: '' })}>
                  <PlusIcon data-icon="inline-start" />
                  {t('mail.addTemplate')}
                </Button>
              </div>
            )}
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  )
}
