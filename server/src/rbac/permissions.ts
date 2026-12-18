import type { DataScope } from '../generated/prisma/enums.js';

/** Every permission the API knows. Roles store these codes; there is no permissions table. */
export const PERMISSION_GROUPS = {
  customer: [
    'customer.read',
    'customer.create',
    'customer.update',
    'customer.delete',
    'customer.transfer_pool',
    'customer.import',
    'customer.export',
  ],
  mail: ['mail.send', 'mail.read_others', 'mail.settings.manage'],
  product: ['product.manage'],
  admin: ['user.manage', 'role.manage', 'department.manage', 'settings.manage', 'audit.view'],
} as const;

export type Permission = (typeof PERMISSION_GROUPS)[keyof typeof PERMISSION_GROUPS][number];

export const PERMISSIONS: readonly Permission[] = Object.values(PERMISSION_GROUPS).flat();

export const isPermission = (code: string): code is Permission => (PERMISSIONS as readonly string[]).includes(code);

export interface BuiltInRole {
  name: string;
  description: string;
  dataScope: DataScope;
  permissions: readonly Permission[];
}

/** Seeded and locked. The code is their source of truth: the seed re-syncs them. */
export const BUILT_IN_ROLES: readonly BuiltInRole[] = [
  { name: 'Admin', description: 'Full access to everything', dataScope: 'ALL', permissions: PERMISSIONS },
  {
    name: 'Manager',
    description: "Manages customers of their department and the departments below it",
    dataScope: 'DEPT_TREE',
    permissions: [...PERMISSION_GROUPS.customer, 'mail.send', 'mail.read_others'],
  },
  {
    name: 'Salesperson',
    description: 'Works on their own customers',
    dataScope: 'OWN',
    permissions: ['customer.read', 'customer.create', 'customer.update', 'customer.transfer_pool', 'mail.send'],
  },
  { name: 'Viewer', description: 'Read-only access to their own customers', dataScope: 'OWN', permissions: ['customer.read'] },
];

export const ADMIN_ROLE_NAME = 'Admin';
