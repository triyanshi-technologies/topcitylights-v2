/** Shapes from server/src/settings, customers/customer-code and drive. */
export interface CompanySettings {
  crmName: string
  logoUrl: string | null
  legalName: string | null
  address: string | null
  city: string | null
  state: string | null
  postalCode: string | null
  countryCode: string | null
  phone: string | null
  email: string | null
  website: string | null
  timezone: string
}
export const SETTINGS_KEY = ['settings'] as const

export interface CustomerCodeFormat {
  prefix: string
  suffix: string
  minDigits: number
  nextNumber: number
  preview: string
}
export const CODE_KEY = ['settings', 'customer-code'] as const

/** The code the server's set_customer_code() trigger gives: padded to minDigits, never cut. */
export const formatCode = (f: Pick<CustomerCodeFormat, 'prefix' | 'suffix' | 'minDigits'>, n: number) =>
  f.prefix + String(n).padStart(f.minDigits, '0') + f.suffix

export type DriveStatus =
  | { connected: false }
  | {
      connected: true
      email: string
      connectedAt: string
      connectedBy: { id: string; name: string } | null
      storage: { type: 'my_drive' } | { type: 'shared_drive'; sharedDriveId: string }
    }
export const DRIVE_KEY = ['settings', 'drive'] as const
