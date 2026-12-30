import { parseUsageEvent } from '../../../lib/usageMetrics.ts'
import { readBoundedJson } from '../../../lib/httpBounds.ts'
import {
  configuredClientSource,
  consumeUsageRateLimit,
  createUsageRateLimitState,
} from '../../../lib/usageRateLimit.ts'

export const dynamic = 'force-dynamic'
const rateLimitState = createUsageRateLimitState()
const noStore = { 'Cache-Control': 'no-store' }

function sinkConfiguration(request: Request) {
  const configured = process.env.LESTER_METRICS_INGEST_URL
  const token = process.env.LESTER_METRICS_INGEST_TOKEN
  if (!configured || !token) return null
  try {
    const url = new URL(configured)
    if (url.username || url.password || url.hash || url.search) return null
    const development = process.env.NODE_ENV !== 'production' && url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname)
    if (url.protocol !== 'https:' && !development) return null
    const source = configuredClientSource(request.headers, process.env.LESTER_METRICS_CLIENT_IP_HEADER)
    return { url, token, source }
  } catch { return null }
}

export function GET(request: Request) {
  return Response.json({ available: Boolean(sinkConfiguration(request)) }, { headers: noStore })
}

export async function POST(request: Request) {
  if (request.headers.get('origin') !== new URL(request.url).origin) {
    return new Response(null, { status: 403, headers: noStore })
  }
  const mediaType = request.headers.get('content-type')?.trim() ?? ''
  if (!/^application\/json(?:\s*;\s*charset\s*=\s*(?:utf-8|"utf-8"))?$/i.test(mediaType)) {
    return new Response(null, { status: 415, headers: noStore })
  }
  const sink = sinkConfiguration(request)
  if (!sink) return Response.json({ error: 'Usage sharing is unavailable.' }, { status: 503, headers: noStore })

  let event
  try {
    event = parseUsageEvent(await readBoundedJson(request, 1_024))
  } catch { return new Response(null, { status: 400, headers: noStore }) }

  const limit = consumeUsageRateLimit(rateLimitState, { device: event.device, source: sink.source })
  if (!limit.allowed) {
    return new Response(null, {
      status: 429,
      headers: { ...noStore, 'Retry-After': String(limit.retryAfterSeconds) },
    })
  }
  try {
    const response = await fetch(sink.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sink.token}` },
      body: JSON.stringify({
        ...event,
        id: event.id.toLowerCase(),
        device: event.device.toLowerCase(),
        session: event.session.toLowerCase(),
      }),
      redirect: 'error',
      signal: AbortSignal.timeout(3_000),
    })
    void response.body?.cancel().catch(() => undefined)
    return new Response(null, { status: response.ok ? 204 : 503, headers: noStore })
  } catch { return new Response(null, { status: 503, headers: noStore }) }
}
