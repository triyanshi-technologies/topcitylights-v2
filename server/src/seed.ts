/**
 * `npm run seed`: syncs the built-in roles from code and bootstraps the first admin.
 * Safe to re-run. Runs without an actor, so the event log records it as SYSTEM.
 *
 *   SEED_ADMIN_EMAIL=you@topcity.com SEED_ADMIN_NAME="Your Name" npm run seed
 *
 * The admin is created INVITED; the script prints an invite link (or they sign in with Google).
 */
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { createHash, randomBytes } from 'node:crypto';
import { INVITE_TTL_MS } from './auth/invites.service.js';
import { PrismaClient } from './generated/prisma/client.js';
import { ADMIN_ROLE_NAME, BUILT_IN_ROLES } from './rbac/permissions.js';
import { seedLookups } from './settings/lookup-lists.js';

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

async function main() {
  for (const role of BUILT_IN_ROLES) {
    const data = {
      description: role.description,
      dataScope: role.dataScope,
      permissions: [...role.permissions],
      isSystem: true,
    };
    await prisma.role.upsert({
      where: { name: role.name },
      create: { name: role.name, ...data },
      update: data,
    });
  }
  console.log(
    `Built-in roles synced: ${BUILT_IN_ROLES.map((r) => r.name).join(', ')}`,
  );
  console.log(`Dropdown values added: ${await seedLookups(prisma)}`);

  const email = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  if (!email) return console.log('SEED_ADMIN_EMAIL not set: no admin created.');
  if (await prisma.user.findUnique({ where: { email } }))
    return console.log(`Admin ${email} already exists.`);

  const admin = await prisma.role.findUniqueOrThrow({
    where: { name: ADMIN_ROLE_NAME },
  });
  const user = await prisma.user.create({
    data: {
      email,
      name: process.env.SEED_ADMIN_NAME?.trim() || email,
      roleId: admin.id,
      status: 'INVITED',
    },
  });
  const token = randomBytes(32).toString('base64url');
  await prisma.invite.create({
    data: {
      id: createHash('sha256').update(token).digest('hex'),
      userId: user.id,
      expiresAt: new Date(Date.now() + INVITE_TTL_MS),
    },
  });
  console.log(
    `Admin ${email} created. Set a password within 72h:\n  ${process.env.WEB_ORIGIN}/accept-invite?token=${token}`,
  );
  console.log('Or sign in with Google using that email.');
}

try {
  await main();
} finally {
  await prisma.$disconnect();
}
