import 'dotenv/config';
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations', seed: 'npm run seed' },
  datasource: {
    // Migrations need a direct (non-pooled) connection: on Supabase, port 5432, not the 6543 pooler.
    url: process.env.DIRECT_URL ?? process.env.DATABASE_URL ?? '',
  },
});
