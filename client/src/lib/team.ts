import { useQuery } from '@tanstack/react-query'
import type { ParseKeys } from 'i18next'
import { api } from '@/lib/api'
import type { Permission } from '@/lib/auth'

/** Shapes from server/src/users and rbac. */
export type UserStatus = 'INVITED' | 'ACTIVE' | 'DISABLED'
export type DataScope = 'OWN' | 'ALL'

export interface TeamUser {
  id: string
  email: string
  name: string
  status: UserStatus
  lastLoginAt: string | null
  createdAt: string
  role: { id: string; name: string }
  googleLinked: boolean
  mfaEnabled?: boolean
}

export interface Role {
  id: string
  name: string
  description: string
  isSystem: boolean
  permissions: Permission[]
  dataScope: DataScope
  userCount: number
}


export const USERS_KEY = ['users'] as const
export const ROLES_KEY = ['roles'] as const
export const DATA_SCOPES: DataScope[] = ['OWN', 'ALL']

export const useUsers = (enabled = true) =>
  useQuery({ queryKey: USERS_KEY, queryFn: ({ signal }) => api.get<TeamUser[]>('/users', signal), enabled })
export const useRoles = (enabled = true) =>
  useQuery({ queryKey: ROLES_KEY, queryFn: ({ signal }) => api.get<Role[]>('/roles', signal), enabled })
/** The permission catalogue, grouped (server PERMISSION_GROUPS). */
export const usePermissionGroups = () =>
  useQuery({
    queryKey: ['permissions'],
    queryFn: ({ signal }) => api.get<Record<string, Permission[]>>('/permissions', signal),
    staleTime: Infinity,
  })

/** i18n keys can't hold dots: customer.read → team.perm.customer_read. */
export const permissionLabel = (p: string) => `team.perm.${p.replace(/\./g, '_')}` as ParseKeys
