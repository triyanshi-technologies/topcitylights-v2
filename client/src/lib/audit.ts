/** A row of server audit_log. Row changes (INSERT/UPDATE/DELETE) hold column values; app events hold meta. */
export interface AuditEntry {
  id: string
  createdAt: string
  actorType: 'USER' | 'SYSTEM'
  actorId: string | null
  action: string
  entity: string | null
  entityId: string | null
  before: Record<string, unknown> | null
  after: Record<string, unknown> | null
  ip: string | null
  requestId: string | null
  meta: Record<string, unknown> | null
}

/** Columns nobody outside engineering needs: keys, bookkeeping, derived and secret values. */
const HIDDEN = new Set([
  'id', 'created_at', 'updated_at', 'created_by', 'code_number', 'name_key', 'search_text', 'contacts_text',
  'last_activity_at', 'customer_id', 'product_id', 'image_mime', 'password_hash', 'google_sub', 'secret',
  'folder_id', 'connected_by', 'last_login_at', 'list',
])

export const ROW_ACTIONS = ['INSERT', 'UPDATE', 'DELETE']

/** The fields worth showing: for an update the changed ones, otherwise the ones with a value. */
export function visibleFields(e: Pick<AuditEntry, 'before' | 'after'>): string[] {
  const keys = [...new Set([...Object.keys(e.before ?? {}), ...Object.keys(e.after ?? {})])].filter((k) => !HIDDEN.has(k))
  if (e.before && e.after) return keys
  const values = e.after ?? e.before ?? {}
  return keys.filter((k) => values[k] !== null && values[k] !== '' && values[k] !== undefined)
}

/** What people call the record: its name, else email, CRM name or code. */
export function recordName(e: Pick<AuditEntry, 'before' | 'after'>): string | null {
  for (const row of [e.after, e.before]) {
    if (!row) continue
    for (const k of ['name', 'email', 'crm_name', 'code']) {
      const v = row[k]
      if (typeof v === 'string' && v.trim()) return v
    }
  }
  return null
}
