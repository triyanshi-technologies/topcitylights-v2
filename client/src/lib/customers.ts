import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { SortDir } from '@/components/column-header'
import { api, API_BASE, ApiError } from '@/lib/api'
import type { Permission } from '@/lib/auth'
import { dayToIso, qs } from '@/lib/format'

/** Shapes from server/src/customers. Every customer has an owner; delete is permanent. */
export type CustomerSort = 'newest' | 'name' | 'lastActivity' | 'type' | 'grade' | 'location' | 'owner' | 'createdAt'

export interface Named {
  id: string
  name: string
}

export interface CustomerRow {
  id: string
  code: string
  name: string
  type: Named | null
  grade: Named | null
  countryCode: string | null
  city: string | null
  owner: Named
  primaryContact: { name: string } | null
  lastActivityAt: string
  createdAt: string
}

export interface Contact {
  id: string
  name: string
  title: string | null
  email: string | null
  phone: string | null
  mobile: string | null
  isPrimary: boolean
  createdAt: string
  updatedAt: string
}

/** Every editable field (server customerFields): only the name is required. */
export interface CustomerFields {
  name: string
  typeId: string | null
  sourceId: string | null
  gradeId: string | null
  businessTypeId: string | null
  countryCode: string | null
  email: string | null
  phone: string | null
  fax: string | null
  website: string | null
  address: string | null
  city: string | null
  state: string | null
  postalCode: string | null
  bankName: string | null
  bankAccount: string | null
  notes: string | null
}

export interface Customer extends CustomerFields {
  id: string
  code: string
  type: Named | null
  source: Named | null
  grade: Named | null
  businessType: Named | null
  ownerId: string
  owner: Named
  createdBy: Named | null
  contacts: Contact[]
  lastActivityAt: string
  createdAt: string
  updatedAt: string
}

export const NOTE_KINDS = ['NOTE', 'CALL', 'MEETING', 'VISIT'] as const
export type NoteKind = (typeof NOTE_KINDS)[number]
export type EventKind = 'CREATED' | 'UPDATED' | 'OWNER_CHANGED' | 'IMPORTED' | NoteKind

export interface TimelineEvent {
  id: string
  at: string
  kind: EventKind
  body: string | null
  meta: {
    changes?: { field: keyof CustomerFields; from: unknown; to: unknown }[]
    contact?: { action: 'added' | 'changed' | 'removed'; name: string }
    product?: { action: 'added' | 'changed' | 'removed'; name: string }
    fromOwnerId?: string | null
    toOwnerId?: string
  } | null
  actor: Named | null
  createdAt: string
  updatedAt: string
}

export interface Product {
  id: string
  name: string
  sku: string
  description: string | null
  isActive: boolean
  /** Relative to the API: use productImage(). */
  imageUrl: string | null
}

export interface CustomerProduct {
  note: string | null
  createdAt: string
  createdBy: Named | null
  product: Product
}

export const productImage = (p: Pick<Product, 'imageUrl'>) => (p.imageUrl ? API_BASE + p.imageUrl : null)

/** Offered in the sort list; the table's column titles offer them all. */
export const SORTS = ['newest', 'name', 'lastActivity'] as const satisfies CustomerSort[]
const ALL_SORTS: CustomerSort[] = [...SORTS, 'type', 'grade', 'location', 'owner', 'createdAt']

/** The filters that live in the URL. Dates are `YYYY-MM-DD`. */
export const FILTER_KEYS = ['typeId', 'sourceId', 'gradeId', 'businessTypeId', 'countryCode', 'ownerId', 'createdFrom', 'createdTo'] as const
export type FilterKey = (typeof FILTER_KEYS)[number]

export interface CustomerQuery {
  sort: CustomerSort
  /** Only when it was chosen: each sort has a usual direction. */
  dir: SortDir | undefined
  /** Sent only from 3 characters: the server's trigram search needs 3. */
  q: string
  filters: Partial<Record<FilterKey, string>>
}

export const MIN_SEARCH = 3

export function readQuery(params: URLSearchParams): CustomerQuery {
  const sort = ALL_SORTS.find((s) => s === params.get('sort')) ?? 'newest'
  const dir = params.get('dir')
  const filters: CustomerQuery['filters'] = {}
  for (const k of FILTER_KEYS) {
    const v = params.get(k)
    if (v) filters[k] = v
  }
  return { sort, dir: dir === 'asc' || dir === 'desc' ? dir : undefined, q: params.get('q') ?? '', filters }
}

/** The API's query string for the list, count and export. */
export function filterQs(query: CustomerQuery, extra: Record<string, string | number | undefined> = {}) {
  const { createdFrom, createdTo, ...rest } = query.filters
  return qs({
    q: query.q.trim().length >= MIN_SEARCH ? query.q.trim() : undefined,
    ...rest,
    createdFrom: createdFrom && dayToIso(createdFrom),
    createdTo: createdTo && dayToIso(createdTo, true),
    ...extra,
  })
}

export const CUSTOMERS_KEY = ['customers'] as const
export const customerKey = (id: string) => [...CUSTOMERS_KEY, 'detail', id] as const

export function useCustomerCount(query: CustomerQuery) {
  return useQuery({
    queryKey: [...CUSTOMERS_KEY, 'count', filterQs(query)],
    queryFn: ({ signal }) => api.get<{ count: number }>(`/customers/count${filterQs(query)}`, signal),
  })
}

export function useCustomer(id: string, enabled = true) {
  return useQuery({
    queryKey: customerKey(id),
    queryFn: ({ signal }) => api.get<Customer>(`/customers/${id}`, signal),
    enabled,
  })
}

/* Dropdown lists (Settings → Dropdown lists). Active values only, in the admin's order. */
export type LookupSlug = 'type' | 'source' | 'grade' | 'business-type' | 'country'
export interface LookupValue {
  id: string
  name: string
  code: string | null
}

export function useLookup(list: LookupSlug) {
  return useQuery({
    queryKey: ['lookups', list],
    queryFn: ({ signal }) => api.get<LookupValue[]>(`/lookups/${list}`, signal),
    staleTime: 5 * 60_000,
  })
}

/** Active users, to pick an owner. The server lists users for `user.manage` only. */
export interface UserOption {
  id: string
  name: string
  email: string
  status: 'INVITED' | 'ACTIVE' | 'DISABLED'
}
export function useActiveUsers(enabled: boolean) {
  return useQuery({
    queryKey: ['users'],
    queryFn: ({ signal }) => api.get<UserOption[]>('/users', signal),
    select: (users) => users.filter((u) => u.status === 'ACTIVE'),
    staleTime: 60_000,
    enabled,
  })
}

/** Choosing an owner needs customer.transfer, and user.manage to list the users (server). */
export const canPickOwner = (can: (p: Permission) => boolean) => can('customer.transfer') && can('user.manage')

export type BulkAction = 'transfer' | 'delete'

/** What a user can do with selected rows (the server checks the same rules). */
export function bulkActionsFor(can: (p: Permission) => boolean): BulkAction[] {
  const actions: BulkAction[] = []
  if (canPickOwner(can)) actions.push('transfer')
  if (can('customer.delete')) actions.push('delete')
  return actions
}

export function useBulkAction() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: { action: BulkAction; ids: string[]; ownerId?: string }) =>
      api.post<{ done: number; skipped: number }>('/customers/bulk', body),
    onSuccess: (_result, { action, ids }) => {
      // Deleted customers' own queries (page, timeline, products) would refetch into a 404: drop them first.
      if (action === 'delete')
        queryClient.removeQueries({
          predicate: (q) => q.queryKey[0] === CUSTOMERS_KEY[0] && ids.some((id) => q.queryKey.includes(id)),
        })
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: CUSTOMERS_KEY }),
  })
}

/**
 * The CSV export of the current filters. Fetched rather than linked, so a failure (403, 500) is
 * shown as an error instead of a JSON page.
 */
export async function downloadExport(query: CustomerQuery) {
  const res = await fetch(`${API_BASE}/customers/export${filterQs(query)}`, { credentials: 'include' })
  if (!res.ok) {
    const json = await res.json().catch(() => null)
    throw new ApiError(res.status, json?.errorCode ?? 'UNKNOWN', json?.message ?? res.statusText)
  }
  const name = /filename="?([^";]+)"?/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? 'customers.csv'
  saveFile(await res.blob(), name)
}

/** Hands a file to the browser's downloads. */
export function saveFile(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  URL.revokeObjectURL(a.href)
}
