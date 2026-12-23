import { useMutation, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2Icon, CircleAlertIcon, FileSpreadsheetIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { api, ApiError, errorMessage } from '@/lib/api'
import { CUSTOMERS_KEY } from '@/lib/customers'

interface RowError {
  row?: number
  field?: string
  message: string
}
interface DryRun {
  rows: number
  valid: number
  errors: RowError[]
}

/** The columns the server reads (server customer-csv.ts); `name` is the only required one. */
const TEMPLATE_COLUMNS = [
  'name', 'email', 'phone', 'fax', 'website', 'address', 'city', 'state', 'postal_code', 'country',
  'type', 'source', 'grade', 'business_type', 'bank_name', 'bank_account', 'notes',
  'contact_name', 'contact_email', 'contact_phone', 'owner_email',
]
const MAX_BYTES = 10 * 1024 * 1024

function downloadTemplate() {
  const a = document.createElement('a')
  // A BOM so Excel opens it as UTF-8 (Chinese names stay readable).
  a.href = URL.createObjectURL(new Blob(['﻿' + TEMPLATE_COLUMNS.join(',') + '\n'], { type: 'text/csv' }))
  a.download = 'customers-template.csv'
  a.click()
  URL.revokeObjectURL(a.href)
}

const upload = (file: File, dryRun: boolean) => {
  const form = new FormData()
  form.append('file', file)
  return api.post<DryRun & { imported?: number }>(`/customers/import?dryRun=${dryRun}`, form)
}

/** Check the file first (nothing is written), then import it all or nothing. */
export function ImportDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [file, setFile] = useState<File | null>(null)

  const check = useMutation({ mutationFn: (f: File) => upload(f, true), meta: { skipErrorToast: true } })
  const run = useMutation({
    mutationFn: (f: File) => upload(f, false),
    meta: { skipErrorToast: true },
    onSuccess: ({ imported }) => {
      void queryClient.invalidateQueries({ queryKey: CUSTOMERS_KEY })
      toast.success(t('customers.import.done', { count: imported ?? 0 }))
      onClose()
    },
  })

  const choose = (f: File | null) => {
    setFile(f)
    check.reset()
    run.reset()
    if (f && f.size <= MAX_BYTES) check.mutate(f)
  }

  const result = check.data
  const failure = check.error ?? run.error
  // A file the server can't read at all (no name column, not CSV) also answers IMPORT_INVALID, with details.
  const failureRows = failure instanceof ApiError ? (failure.details ?? []) : []
  const rowErrors = result?.errors ?? failureRows
  const tooBig = !!file && file.size > MAX_BYTES

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t('customers.import.title')}</DialogTitle>
          <DialogDescription>{t('customers.import.description')}</DialogDescription>
        </DialogHeader>

        <Field data-invalid={tooBig}>
          <FieldLabel htmlFor="import-file">{t('customers.import.file')}</FieldLabel>
          <Input
            id="import-file"
            type="file"
            accept=".csv,text/csv"
            aria-invalid={tooBig}
            onChange={(e) => choose(e.target.files?.[0] ?? null)}
          />
          <FieldDescription>
            {tooBig ? t('errors.PAYLOAD_TOO_LARGE') : t('customers.import.fileHint')}{' '}
            <Button type="button" variant="link" className="h-auto p-0" onClick={downloadTemplate}>
              {t('customers.import.template')}
            </Button>
          </FieldDescription>
        </Field>

        {check.isPending && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Spinner /> {t('customers.import.checking')}
          </p>
        )}

        {failure && (
          <Alert variant="destructive">
            <CircleAlertIcon />
            <AlertTitle>{errorMessage(failure)}</AlertTitle>
            {failure instanceof ApiError && failure.code === 'IMPORT_INVALID' && !failureRows.length && (
              <AlertDescription>{failure.message}</AlertDescription>
            )}
          </Alert>
        )}

        {result && !rowErrors.length && (
          <Alert>
            <CheckCircle2Icon className="text-success" />
            <AlertTitle>{t('customers.import.readyTitle', { count: result.valid })}</AlertTitle>
          </Alert>
        )}

        {result && rowErrors.length > 0 && (
          <Alert variant="destructive">
            <FileSpreadsheetIcon />
            <AlertTitle>{t('customers.import.errorsTitle', { count: result.rows - result.valid, rows: result.rows })}</AlertTitle>
            <AlertDescription>{t('customers.import.errorsHint')}</AlertDescription>
          </Alert>
        )}

        {rowErrors.length > 0 && (
          <div className="max-h-64 overflow-auto rounded-lg border">
            <Table>
              <TableHeader className="sticky top-0 bg-table-head">
                <TableRow>
                  <TableHead className="w-16">{t('customers.import.row')}</TableHead>
                  <TableHead className="w-40">{t('customers.import.column')}</TableHead>
                  <TableHead>{t('customers.import.problem')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rowErrors.map((e, i) => (
                  <TableRow key={i}>
                    <TableCell className="font-mono">{e.row ?? '-'}</TableCell>
                    <TableCell className="font-mono text-xs">{e.field ?? '-'}</TableCell>
                    <TableCell>{e.message}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            disabled={!file || !result || rowErrors.length > 0 || run.isPending}
            onClick={() => file && run.mutate(file)}
          >
            {run.isPending && <Spinner data-icon="inline-start" />}
            {t('customers.import.submit', { count: result?.valid ?? 0 })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
