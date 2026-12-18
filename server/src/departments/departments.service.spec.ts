import { describe, expect, it, vi } from 'vitest';
import { DepartmentsService } from './departments.service.js';

function setup({ subtree = ['d1'], children = 0, users = 0 } = {}) {
  const prisma = {
    base: {
      department: {
        findUnique: vi.fn().mockResolvedValue({ id: 'x' }),
        count: vi.fn().mockResolvedValue(children),
      },
      user: { count: vi.fn().mockResolvedValue(users) },
      $queryRaw: vi.fn().mockResolvedValue(subtree.map((id) => ({ id }))),
    },
    db: {
      department: { update: vi.fn().mockResolvedValue({}), delete: vi.fn() },
    },
  } as any;
  return { svc: new DepartmentsService(prisma), prisma };
}

describe('DepartmentsService', () => {
  it('refuses to move a department under its own descendant', async () => {
    const { svc } = setup({ subtree: ['d1', 'd2'] });
    await expect(svc.update('d1', { parentId: 'd2' })).rejects.toMatchObject({
      status: 400,
      errorCode: 'INVALID_PARENT',
    });
  });

  it('refuses to make a department its own parent', async () => {
    const { svc } = setup({ subtree: ['d1'] });
    await expect(svc.update('d1', { parentId: 'd1' })).rejects.toMatchObject({
      status: 400,
      errorCode: 'INVALID_PARENT',
    });
  });

  it('allows a move elsewhere', async () => {
    const { svc, prisma } = setup({ subtree: ['d1', 'd2'] });
    await svc.update('d1', { parentId: 'd9' });
    expect(prisma.db.department.update).toHaveBeenCalled();
  });

  it('refuses to delete a department with children or users', async () => {
    await expect(setup({ children: 1 }).svc.remove('d1')).rejects.toMatchObject(
      { status: 409, errorCode: 'DEPARTMENT_IN_USE' },
    );
    await expect(setup({ users: 2 }).svc.remove('d1')).rejects.toMatchObject({
      status: 409,
      errorCode: 'DEPARTMENT_IN_USE',
    });
  });
});
