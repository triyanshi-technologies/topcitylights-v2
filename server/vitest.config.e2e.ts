import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    // Real Postgres, often a remote one (Supabase): each query is a network round trip.
    // A test that times out keeps running and corrupts the next one, so leave room.
    testTimeout: 60_000,
    hookTimeout: 180_000,
  },
});
