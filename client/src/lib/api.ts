import i18n from '@/i18n'

/** The API's error envelope, thrown by every call that fails. `code` is the server's `errorCode`. */
export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly details?: { field?: string; message: string; row?: number }[]
  readonly requestId?: string

  constructor(status: number, code: string, message: string, details?: ApiError['details'], requestId?: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.details = details
    this.requestId = requestId
  }
}

export interface Page<T> {
  items: T[]
  /** All matching rows, for page numbers. */
  total?: number
}

// Same-origin /api in dev (Vite proxy). Set VITE_API_URL when the API lives on another origin.
export const API_BASE = import.meta.env.VITE_API_URL ?? '/api'

async function request<T>(method: string, path: string, body?: unknown, signal?: AbortSignal) {
  const isForm = body instanceof FormData
  let res: Response
  try {
    res = await fetch(API_BASE + path, {
      method,
      credentials: 'include',
      signal,
      headers: body === undefined || isForm ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
    })
  } catch (err) {
    if (signal?.aborted) throw err
    throw new ApiError(0, 'NETWORK_ERROR', 'Network error')
  }

  const json = await res.json().catch(() => null)
  if (!res.ok || !json?.success) {
    throw new ApiError(
      res.status,
      json?.errorCode ?? (res.status >= 500 ? 'INTERNAL_ERROR' : 'UNKNOWN'),
      json?.message ?? res.statusText,
      json?.details,
      json?.requestId ?? res.headers.get('x-request-id') ?? undefined,
    )
  }
  return json as { data: T; meta?: { total?: number } }
}

export const api = {
  get: <T>(path: string, signal?: AbortSignal) => request<T>('GET', path, undefined, signal).then((r) => r.data),
  /** Lists: `data` is the page, `meta.total` counts every row (only sent for ?page=). */
  page: <T>(path: string, signal?: AbortSignal): Promise<Page<T>> =>
    request<T[]>('GET', path, undefined, signal).then((r) => ({ items: r.data, total: r.meta?.total })),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, body ?? {}).then((r) => r.data),
  put: <T>(path: string, body?: unknown) => request<T>('PUT', path, body ?? {}).then((r) => r.data),
  patch: <T>(path: string, body?: unknown) => request<T>('PATCH', path, body ?? {}).then((r) => r.data),
  delete: <T>(path: string, body?: unknown) => request<T>('DELETE', path, body).then((r) => r.data),
}

/** A message for people, in the current language: known codes are translated, others fall back to the server's text. */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    const key = `errors.${error.code}`
    if (i18n.exists(key)) return i18n.t(key as 'errors.UNKNOWN')
    if (error.message) return error.message
  }
  return i18n.t('errors.UNKNOWN')
}
