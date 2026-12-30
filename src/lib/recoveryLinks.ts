import { HASH_PATTERN, lockVerificationLink, validAddress } from './projectJourney.ts'

// Only a complete, typed identifier can become a path segment. The caller
// supplies the fixed Lester explorer origin, never an origin from a handoff.
export function explorerAddressPath(address: unknown): string | null {
  return validAddress(address) ? `/address/${encodeURIComponent(address)}` : null
}

export function explorerTransactionPath(hash: unknown): string | null {
  return typeof hash === 'string' && HASH_PATTERN.test(hash) ? `/tx/${encodeURIComponent(hash)}` : null
}

export function publicCertificateUrl(locker: string, id: string): string | null {
  try {
    const path = lockVerificationLink(locker, id)
    const url = new URL(path, 'https://www.lester-labs.com')
    if (url.origin !== 'https://www.lester-labs.com' || url.pathname !== '/locker/verify') return null
    return url.href
  } catch {
    return null
  }
}
