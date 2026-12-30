# Optional usage measurement

Usage sharing defaults to off. Users can change it on `/setup` or
`/transactions`. Only a random browser ID, session ID, event ID, fixed action,
fixed tool name, and development/browser flag are accepted. No wallet address,
transaction hash, form values, or full URL is collected. These are client-reported
signals, not authenticated people or proof of on-chain adoption.

The application uses the existing persistent LiteForge explorer archive for
activity discovery. Its shared gateway validates record identity and page cursors, publishes coverage
and freshness, and caches responses. Archive records are discovery data, not
independent receipt proofs. Transaction reconciliation and certificate verification
check the live chain separately. The
archive may omit historical records; it is not claimed to be a complete index.

## Hosted storage still needed

The current Vercel application has no configured durable usage store. Never put
a live SQLite database on Vercel's ephemeral function filesystem. The bundled
dependency-free service in `services/metrics/` can run under the approved Node
runtime on an existing private host with persistent storage, behind an HTTPS
reverse proxy. An existing managed ingest service can instead implement the same
small event schema and 30-day retention contract.

Configure the following server-only values in the approved hosting environment.

- Set `LESTER_METRICS_INGEST_URL` to the HTTPS `/events` endpoint without URL credentials, query or fragment.
- Set `LESTER_METRICS_INGEST_TOKEN` to a dedicated random secret and keep it out of source control.
- Leave `LESTER_METRICS_CLIENT_IP_HEADER` unset unless the trusted edge
  overwrites the header on every request with a single client IP and clients
  cannot reach the origin directly. Supported names are `cf-connecting-ip`,
  `fly-client-ip` and `x-vercel-forwarded-for`. An unsupported setting or a
  missing, malformed or multi-address value in the configured header disables
  sharing for that request.

The standalone service also requires `LESTER_METRICS_DIRECTORY`, an absolute
private directory with mode `0700`, outside the app's public directory. It binds
only to `127.0.0.1:8788`; `LESTER_METRICS_PORT` may choose another unprivileged
port. Start using `node services/metrics/server.mjs` under a process manager.
Give it no production wallet, signing, SSH, or cloud credentials. Restrict proxy
request size/rate and network access to the approved application. Store backups
privately and expire them within the same retention period.

`GET /report` uses the same bearer authorization and returns aggregate counts,
not browser IDs. It reports events, participating browsers and sessions by tool,
completed sessions, and browsers active on multiple days in the last seven days.
Records expire after 30 days; development events are excluded. The store caps at
200,000 events and fails closed when full.

## Application request limits

Each application instance allows up to 300 forwarding attempts in a fixed
60-second window, with limits of 30 per device and 60 per client IP when the
trusted header is configured. Sink failures count toward these limits. The
limiter keeps only keyed digests of device IDs and IP addresses in memory. The
first request after expiry resets its counters and rotates the key. The app
never sends the IP address to the usage store.

Apply shared request limits at the proxy too. Counters reset on restart,
different instances have separate budgets, and clients can change device IDs.
Check that the proxy does not log the event body or authorization header.

`POST /api/usage` accepts same-origin JSON up to 1,024 bytes. It returns 204
on success, 400 for a bad or oversized payload, 403 for an origin mismatch,
415 for an unsupported media type, or 429 with `Retry-After` in seconds when
a budget is exhausted. A 503 indicates unavailable configuration or an ingest
failure. Check the trusted header configuration and sink availability before
attempting another request.

When no sink is configured, the UI disables opt-in and the API returns
unavailable. No usage event is silently represented as stored.
