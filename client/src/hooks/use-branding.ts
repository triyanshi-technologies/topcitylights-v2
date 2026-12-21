import { useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'

export interface Branding {
  crmName: string
  logoUrl: string | null
}

/** Public: the CRM name and logo, shown in the sidebar and on the sign-in page. */
export function useBranding() {
  return useQuery({
    queryKey: ['branding'],
    queryFn: ({ signal }) => api.get<Branding>('/settings/branding', signal),
    staleTime: Infinity,
  })
}
