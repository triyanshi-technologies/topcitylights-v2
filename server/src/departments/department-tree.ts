import type { PrismaClient } from '../generated/prisma/client.js';
import type { Tx } from '../prisma/prisma.service.js';

/** The department and every department below it. UNION (not UNION ALL) stops on a cycle. */
export async function subtreeIds(db: PrismaClient | Tx, rootId: string): Promise<string[]> {
  const rows = await db.$queryRaw<{ id: string }[]>`
    WITH RECURSIVE tree AS (
      SELECT id FROM departments WHERE id = ${rootId}::uuid
      UNION
      SELECT d.id FROM departments d JOIN tree t ON d.parent_id = t.id
    )
    SELECT id::text AS id FROM tree`;
  return rows.map((r) => r.id);
}
