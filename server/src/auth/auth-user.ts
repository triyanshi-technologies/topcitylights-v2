import type { DataScope, UserStatus } from '../generated/prisma/enums.js';

/** The signed-in user, reloaded on every request. Never carries secrets. */
export interface AuthUser {
  id: string;
  email: string;
  name: string;
  status: UserStatus;
  departmentId: string | null;
  role: {
    id: string;
    name: string;
    isSystem: boolean;
    permissions: string[];
    dataScope: DataScope;
  };
  /** Departments the user's data scope covers: [] for OWN and ALL. */
  scopeDepartmentIds: string[];
}

declare module '@nestjs/authentication' {
  interface AuthenticationTypes {
    user: AuthUser;
  }
}
