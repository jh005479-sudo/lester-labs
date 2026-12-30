import { createHmac, randomBytes } from 'node:crypto'
import { isIP, SocketAddress } from 'node:net'

const WINDOW_MS = 60_000
const DEVICE_LIMIT = 30
const SOURCE_LIMIT = 60
const PROCESS_LIMIT = 300
const TRUSTED_CLIENT_IP_HEADERS = new Set(['cf-connecting-ip', 'fly-client-ip', 'x-vercel-forwarded-for'])

// Only opt in behind a proxy that overwrites the header with exactly one IP.
// Missing or ambiguous data must not silently disable the configured quota.
export function configuredClientSource(headers: Headers, configuredHeader: string | undefined): string | null {
  const header = configuredHeader?.trim().toLowerCase()
  if (!header) return null
  if (!TRUSTED_CLIENT_IP_HEADERS.has(header)) throw new Error('Unsupported client address header.')
  const value = headers.get(header)?.trim()
  if (!value || value.length > 45 || value.includes('%')) throw new Error('Missing or invalid client address.')
  const family = isIP(value)
  if (family === 4) return value
  if (family !== 6) throw new Error('Invalid client address.')
  const canonical = new SocketAddress({ address: value, family: 'ipv6' }).address
  // SocketAddress renders IPv4-mapped IPv6 addresses with a dotted IPv4 suffix.
  return canonical.replace(/^::ffff:(?=\d+\.)/, '')
}

export function createUsageRateLimitState() {
  return {
    expires: 0,
    count: 0,
    devices: new Map<string, number>(),
    sources: new Map<string, number>(),
    key: randomBytes(32),
  }
}

export function consumeUsageRateLimit(
  state: ReturnType<typeof createUsageRateLimitState>,
  input: { device: string; source: string | null; now?: number },
) {
  const now = input.now ?? Date.now()
  if (state.expires <= now) {
    state.count = 0
    state.devices.clear()
    state.sources.clear()
    state.key = randomBytes(32)
    state.expires = now + WINDOW_MS
  }
  const retryAfterSeconds = Math.ceil((state.expires - now) / 1_000)
  if (state.count >= PROCESS_LIMIT) return { allowed: false, retryAfterSeconds }

  const keyFor = (value: string) => createHmac('sha256', state.key).update(value).digest('hex')
  const device = keyFor(input.device.toLowerCase())
  const deviceCount = state.devices.get(device) ?? 0
  if (deviceCount >= DEVICE_LIMIT) return { allowed: false, retryAfterSeconds }
  const source = input.source === null ? null : keyFor(input.source)
  const sourceCount = source === null ? 0 : (state.sources.get(source) ?? 0)
  if (sourceCount >= SOURCE_LIMIT) return { allowed: false, retryAfterSeconds }

  // Only admitted events allocate entries or spend another quota. With one
  // shared window each map can contain at most PROCESS_LIMIT distinct keys.
  state.count++
  state.devices.set(device, deviceCount + 1)
  if (source !== null) state.sources.set(source, sourceCount + 1)
  return { allowed: true, retryAfterSeconds: 0 }
}
