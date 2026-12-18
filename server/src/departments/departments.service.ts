import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import { PrismaService } from '../prisma/prisma.service.js';
import { subtreeIds } from './department-tree.js';

export const departmentSchema = z.object({
  name: z.string().trim().min(1).max(100),
  parentId: z.uuid().nullable().default(null),
});
export const departmentUpdateSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  parentId: z.uuid().nullable().optional(),
});

@Injectable()
export class DepartmentsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Flat list; the client builds the tree from parentId. */
  list() {
    return this.prisma.base.department.findMany({
      orderBy: { name: 'asc' },
      select: { id: true, name: true, parentId: true, _count: { select: { users: true } } },
    });
  }

  async create(input: z.infer<typeof departmentSchema>) {
    if (input.parentId) await this.find(input.parentId, 'Parent department not found', BadRequestException);
    return this.prisma.db.department.create({ data: input });
  }

  async update(id: string, input: z.infer<typeof departmentUpdateSchema>) {
    await this.find(id);
    if (input.parentId) {
      await this.find(input.parentId, 'Parent department not found', BadRequestException);
      // ponytail: check-then-write; two concurrent moves could still form a cycle. subtreeIds() stops on cycles, so reads stay safe.
      if ((await subtreeIds(this.prisma.base, id)).includes(input.parentId)) {
        throw new BadRequestException('A department cannot be moved under itself or its own sub-department');
      }
    }
    return this.prisma.db.department.update({ where: { id }, data: input });
  }

  async remove(id: string) {
    await this.find(id);
    const [children, users] = await Promise.all([
      this.prisma.base.department.count({ where: { parentId: id } }),
      this.prisma.base.user.count({ where: { departmentId: id } }),
    ]);
    if (children || users) throw new ConflictException('Move its sub-departments and users elsewhere first');
    await this.prisma.db.department.delete({ where: { id } });
  }

  private async find(id: string, message = 'Department not found', Err: new (m: string) => Error = NotFoundException) {
    const d = await this.prisma.base.department.findUnique({ where: { id }, select: { id: true } });
    if (!d) throw new Err(message);
  }
}
