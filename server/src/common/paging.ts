import { z } from 'zod';

/** `?page=3`, instead of a cursor. */
export const pageNumber = z.coerce.number().int().min(1).max(100_000).optional();

/** `?dir=`: without it each sort uses its usual direction. */
export const sortDir = z.enum(['asc', 'desc']).optional();

/** Rows before the page; undefined without a page number (cursor paging). */
export const skipRows = (q: { page?: number; limit: number }) => (q.page ? (q.page - 1) * q.limit : undefined);
