# Connecting other EMR systems

Admins manage everything in the staff portal under **Integrations**. Data moves four ways.

| Direction | How | Where in the portal |
| --- | --- | --- |
| We pull from their API | FHIR R4 over https, on demand (one patient by QID or MRN) or on a schedule (hourly or daily: everything new or changed since the last sync) | Integrations → Connect an EMR; EMR import → Pull one patient |
| They push to us | Signed webhook: `POST /webhooks/emr/<short-name>` with FHIR JSON or HL7 v2 | Connection → "They can also send data to us by webhook" |
| They read from us | FHIR R4 read API under `/ext/v1` with an API key and scopes | Integrations → Systems that read from us |
| We notify them | Signed outbound webhooks for `report.released`, `appointment.booked`, `appointment.cancelled` | Integrations → Webhooks we send |

File import (FHIR bundle upload, HL7 paste) stays on the **EMR import** page.

## Signing scheme (both directions)

```
X-Webhook-Timestamp: 1765280000                     (unix seconds)
X-Webhook-Signature: sha256=<hex HMAC-SHA256(secret, timestamp + "." + raw body)>
```

Requests more than 5 minutes old are refused. Example sender in Node:

```js
const ts = String(Math.floor(Date.now() / 1000));
const sig = 'sha256=' + crypto.createHmac('sha256', secret).update(`${ts}.${body}`).digest('hex');
await fetch(`${API}/webhooks/emr/hmc`, { method: 'POST', body, headers: { 'Content-Type': 'application/fhir+json', 'X-Webhook-Timestamp': ts, 'X-Webhook-Signature': sig } });
```

Inbound answers `202` with counts only (`importId`, `patients`, `reports`, `medicines`, `skipped`, `errors`), never patient data.

## Sign-in to their API

No sign-in, API key in a named header, bearer token, username and password (Basic), or OAuth2 client credentials (SMART backend services style: token URL, client id, client secret, scope). Tokens are cached in memory until shortly before they expire.

## Our read API (`/ext/v1`)

| Route | Scope |
| --- | --- |
| `GET /ext/v1/metadata` | none (key still needed) |
| `GET /ext/v1/Patient?identifier=<QID or MRN>` | `patients.read` |
| `GET /ext/v1/Patient/{id}` | `patients.read` |
| `GET /ext/v1/Patient/{id}/$everything` | `patients.read`, plus results/medicines/appointments as the key's scopes allow |
| `GET /ext/v1/DiagnosticReport/{id}` | `results.read` |
| `GET /ext/v1/Appointment/{id}` | `appointments.read` |

Send the key as `Authorization: Bearer ck_live_...` or `X-API-Key`. 300 requests per minute per address.

## Outbound webhook payload

```json
{ "id": "…", "event": "report.released", "occurredAt": "2026-12-09T12:00:00Z",
  "data": { "patientId": "…", "reportId": "…" },
  "links": { "patient": "https://api…/ext/v1/Patient/…", "report": "https://api…/ext/v1/DiagnosticReport/…" } }
```

Retries after 1 min, 5 min, 30 min, 2 h and 6 h, then marked failed. The last 10 deliveries show in the portal.

## Safety rules

- Secrets (their API keys, passwords, client secrets, webhook secrets) are encrypted with AES-256-GCM using `INTEGRATION_ENCRYPTION_KEY`; the API never returns them. Our API keys are stored as SHA-256 hashes only.
- Every outgoing call is https only and must resolve to a public address (no private networks, no redirects, 15 s timeout, 10 MB limit). `http://localhost` is allowed outside production for testing.
- Imported results stay hidden from patients until a doctor releases them. Imports never overwrite names or move an MRN to another person, and are idempotent on the source id.
- Only released results ever leave through `/ext/v1`. Webhook notices carry ids and links, never names or values.
- Every connection change, key, pull, sync, webhook import and external read is in the audit log.
- Scheduled syncs and webhook deliveries claim work with a database lease, so running several API instances is safe.
