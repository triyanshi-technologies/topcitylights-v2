import type { ParseKeys } from 'i18next'
import { useTranslation } from 'react-i18next'
import { recordName, ROW_ACTIONS, type AuditEntry } from '@/lib/audit'
import { useCan } from '@/lib/auth'
import { useLookup } from '@/lib/customers'
import { countryName, formatDateTime } from '@/lib/format'
import { permissionLabel, useRoles, useUsers } from '@/lib/team'
import { roleName } from '@/lib/user'

/** i18n keys can't hold dots: auth.login → audit.actions.auth_login. */
const key = (group: string, code: string) => `audit.${group}.${code.replace(/\./g, '_')}` as ParseKeys
/** "postal_code" → "Postal code", for a column no label covers. */
const humanize = (s: string) => s.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase())
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/

/**
 * Turns audit entries into plain language: names instead of ids (users, roles, dropdown values),
 * labels instead of column names, and readable values. Ids it can't resolve become "a user" etc.
 */
export function useAuditText() {
  const { t } = useTranslation()
  const can = useCan()
  const users = useUsers(can('user.manage'))
  const roles = useRoles(can('role.manage') || can('user.manage'))
  const lookups = [useLookup('type'), useLookup('source'), useLookup('grade'), useLookup('business-type')]

  const userNames = new Map((users.data ?? []).map((u) => [u.id, u.name || u.email]))
  const roleNames = new Map((roles.data ?? []).map((r) => [r.id, roleName(t, r.name)]))
  const lookupNames = new Map(lookups.flatMap((l) => l.data ?? []).map((v) => [v.id, v.name]))

  const actor = (e: AuditEntry) =>
    e.actorType === 'SYSTEM' ? t('audit.system') : e.actorId ? (userNames.get(e.actorId) ?? t('audit.someone')) : t('audit.anonymous')
  const action = (code: string) => t(key('actions', code), { defaultValue: humanize(code) })
  const entity = (code: string | null) => (code ? t(key('entities', code), { defaultValue: humanize(code) }) : '')
  const field = (column: string) => t(key('fields', column), { defaultValue: humanize(column) })

  function value(column: string, v: unknown): string {
    if (v === null || v === undefined || v === '') return '-'
    if (column === 'image_file_id') return t('audit.imageAdded')
    if (typeof v === 'boolean') return v ? t('audit.yes') : t('audit.no')
    if (column === 'country_code' && typeof v === 'string') return countryName(v)
    if (column === 'permissions' && Array.isArray(v)) return v.length ? v.map((p) => t(permissionLabel(String(p)), { defaultValue: String(p) })).join(', ') : t('audit.none')
    if (column === 'data_scope') return t(key('scopes', String(v)), { defaultValue: String(v) })
    if (column === 'status') return t(key('statuses', String(v)), { defaultValue: humanize(String(v).toLowerCase()) })
    if (column === 'owner_id' || column === 'user_id' || column === 'connected_by') return userNames.get(String(v)) ?? t('audit.someone')
    if (column === 'role_id') return roleNames.get(String(v)) ?? t('audit.aRole')
    if (/^(type|source|grade|business_type)_id$/.test(column)) return lookupNames.get(String(v)) ?? t('customers.timeline.retiredValue')
    if (typeof v === 'string' && ISO.test(v)) return formatDateTime(v)
    if (Array.isArray(v)) return v.join(', ')
    if (typeof v === 'object') return t('audit.changed')
    return String(v)
  }

  /** "Created Customer "Acme"" / "Signed in". Row changes name the record; events say what happened. */
  function summary(e: AuditEntry) {
    // Mid-sentence after the actor's name: "Admin created …", not "Admin Created …".
    const what = action(e.action).replace(/^\p{Lu}(?!\p{Lu})/u, (c) => c.toLowerCase())
    if (!ROW_ACTIONS.includes(e.action)) return what
    // An update stores only the changed columns: name roles, users and dropdown values by their id.
    const byId = e.entityId && (e.entity === 'roles' ? roleNames : e.entity === 'users' ? userNames : e.entity === 'lookup_values' ? lookupNames : null)
    const name = recordName(e) ?? (byId ? (byId.get(e.entityId!) ?? null) : null)
    return name ? t('audit.summaryNamed', { action: what, entity: entity(e.entity), name }) : t('audit.summary', { action: what, entity: entity(e.entity) })
  }

  /** How someone signed in, as the profile's login history says it. */
  const method = (m: string) =>
    t(`account.methods.${({ 'oidc:google': 'google', 'recovery-code': 'recoveryCode' } as Record<string, string>)[m] ?? m}` as ParseKeys, { defaultValue: m })

  /** An app event's details as label: value pairs; nested filters and ids are left out. */
  function details(meta: Record<string, unknown> | null) {
    return Object.entries(meta ?? {})
      .filter(([k, v]) => v !== null && v !== undefined && typeof v !== 'object' && !/id$/i.test(k))
      .map(([k, v]) => [t(key('meta', k), { defaultValue: humanize(k) }), k === 'method' ? method(String(v)) : typeof v === 'boolean' ? value(k, v) : String(v)] as const)
  }

  return { actor, action, entity, field, value, summary, details }
}
