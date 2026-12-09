import { API_SCOPES, WEBHOOK_EVENTS, type ApiClientDto, type EmrConnectionDto, type WebhookSubscriptionDto } from '@hospital/shared';
import Link from 'next/link';
import { ActionButton, ActionForm } from '@/components/forms';
import { fmtDateTime, staffApi } from '@/lib/api';
import {
  createApiClient,
  createWebhook,
  deleteWebhook,
  revokeApiClient,
  rotateWebhookSecret,
  setWebhookActive,
  syncConnection,
  testConnection,
  testWebhook,
} from '../../actions';

const PUBLIC_API = (process.env.PUBLIC_API_URL ?? process.env.API_URL ?? 'http://localhost:3000').replace(/\/$/, '');
const AUTH_LABEL: Record<string, string> = { NONE: 'no sign-in', API_KEY: 'API key', BEARER: 'bearer token', BASIC: 'username + password', OAUTH2_CLIENT_CREDENTIALS: 'OAuth2' };
const SCHEDULE: Record<string, string> = { MANUAL: 'by hand', HOURLY: 'every hour', DAILY: 'every day' };

export default async function IntegrationsPage() {
  const [connections, clients, hooks] = await Promise.all([
    staffApi<EmrConnectionDto[]>('/staff/integrations/connections'),
    staffApi<ApiClientDto[]>('/staff/integrations/api-clients'),
    staffApi<WebhookSubscriptionDto[]>('/staff/integrations/webhooks'),
  ]);
  return (
    <>
      <div>
        <h1 className="fade">Integrations</h1>
        <p className="muted fade" style={{ margin: 0 }}>
          Connect other EMR, lab and hospital systems. Data can come in three ways (we pull, they push by webhook, or a file import), and other systems can read from us with an API key or get webhook notices.
          Every secret is stored encrypted and shown only once. Every read and change is in the audit log.
        </p>
      </div>

      {/* ---------- Other EMRs ---------- */}
      <section className="stack">
        <div className="head">
          <h2>Other EMRs we receive data from</h2>
          <Link className="btn" href="/integrations/connections/new">Connect an EMR</Link>
        </div>
        {connections.length === 0 ? <div className="card muted">No EMR connected yet.</div> : null}
        {connections.map((c) => (
          <div className="card stack" key={c.id}>
            <div className="head">
              <div>
                <h2>{c.name} <span className="badge">{c.slug}</span> {c.active ? null : <span className="badge bad">off</span>}</h2>
                <div className="muted">
                  {c.baseUrl ? `${new URL(c.baseUrl).host} · ${AUTH_LABEL[c.authType]} · sync ${SCHEDULE[c.syncSchedule]}` : 'Webhook only'}
                  {c.lastSyncAt ? ` · last sync ${fmtDateTime(c.lastSyncAt)}` : ''}
                </div>
                {c.lastSyncStatus ? <div className={c.lastSyncStatus.startsWith('OK') ? 'note ok' : 'note err'}>{c.lastSyncStatus}</div> : null}
              </div>
              <Link className="btn small ghost" href={`/integrations/connections/${c.id}`}>Edit</Link>
            </div>
            <div className="row">
              {c.baseUrl ? <ActionButton label="Test connection" tone="ghost" action={testConnection.bind(null, c.id)} /> : null}
              {c.baseUrl ? <ActionButton label="Sync now" tone="ghost" action={syncConnection.bind(null, c.id)} /> : null}
              {c.baseUrl ? <Link className="btn small ghost" href="/emr">Pull one patient</Link> : null}
            </div>
            {c.inboundEnabled ? (
              <details>
                <summary>Webhook for {c.name} to send us data</summary>
                <div className="stack" style={{ marginTop: 10 }}>
                  <div>POST <code className="path">{PUBLIC_API}{c.webhookPath}</code></div>
                  <div className="muted">
                    Body: a FHIR R4 Bundle or resource (<code className="path">application/fhir+json</code>) or HL7 v2 ORU^R01 (<code className="path">text/plain</code>).
                    Headers: <code className="path">X-Webhook-Timestamp</code> (unix seconds) and <code className="path">X-Webhook-Signature: sha256=HMAC_SHA256(secret, timestamp + &quot;.&quot; + body)</code>. Requests older than 5 minutes are refused.
                  </div>
                  <ActionButton label={c.hasWebhookSecret ? 'Make a new signing secret' : 'Make signing secret'} tone="ghost" confirm={c.hasWebhookSecret ? 'The current secret will stop working at once. Continue?' : undefined} action={rotateWebhookSecret.bind(null, c.id)} />
                </div>
              </details>
            ) : null}
          </div>
        ))}
      </section>

      {/* ---------- Our API ---------- */}
      <section className="stack">
        <h2>Systems that read from us (API keys)</h2>
        <div className="card stack">
          <p className="muted" style={{ margin: 0 }}>
            FHIR R4 read API at <code className="path">{PUBLIC_API}/ext/v1</code>: <code className="path">Patient?identifier=</code>, <code className="path">Patient/&#123;id&#125;/$everything</code>,{' '}
            <code className="path">DiagnosticReport/&#123;id&#125;</code>, <code className="path">Appointment/&#123;id&#125;</code>. Send the key as <code className="path">Authorization: Bearer</code> or <code className="path">X-API-Key</code>.
            Only results released by a doctor are ever shared.
          </p>
          {clients.length ? (
            <table>
              <thead><tr><th>Name</th><th>Key</th><th>Scopes</th><th>Last used</th><th /></tr></thead>
              <tbody>
                {clients.map((k) => (
                  <tr key={k.id}>
                    <td>{k.name}</td>
                    <td><code className="path">{k.keyPrefix}…</code></td>
                    <td>{k.scopes.join(', ')}</td>
                    <td className="muted">{k.lastUsedAt ? fmtDateTime(k.lastUsedAt) : 'never'}</td>
                    <td>{k.active ? <ActionButton label="Revoke" tone="danger" confirm={`Revoke the key for ${k.name}? It stops working at once.`} action={revokeApiClient.bind(null, k.id)} /> : <span className="badge bad">revoked</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
          <ActionForm action={createApiClient} submit="Make API key" resetOnSuccess>
            <label>System name<input name="name" required minLength={2} placeholder="Partner hospital EMR" /></label>
            <div className="checks">
              {API_SCOPES.map((s) => <label key={s}><input type="checkbox" name="scopes" value={s} defaultChecked={s === 'patients.read'} /> {s}</label>)}
            </div>
          </ActionForm>
        </div>
      </section>

      {/* ---------- Outbound webhooks ---------- */}
      <section className="stack">
        <h2>Webhooks we send</h2>
        <div className="card stack">
          <p className="muted" style={{ margin: 0 }}>
            We POST a signed notice (event, ids and an API link, never test values or names) when something happens. The receiver fetches details with its API key.
            Signature header: <code className="path">X-Webhook-Signature</code>, same scheme as above. Failed sends are retried for about 9 hours.
          </p>
          {hooks.map((h) => (
            <div key={h.id} className="card stack" style={{ background: 'var(--bg)' }}>
              <div className="head">
                <div>
                  <strong>{h.name}</strong> {h.active ? null : <span className="badge bad">off</span>}
                  <div className="muted">{h.url} · {h.events.join(', ')}</div>
                </div>
                <div className="row">
                  <ActionButton label="Send test" tone="ghost" action={testWebhook.bind(null, h.id)} />
                  <ActionButton label={h.active ? 'Turn off' : 'Turn on'} tone="ghost" action={setWebhookActive.bind(null, h.id, !h.active)} />
                  <ActionButton label="Delete" tone="danger" confirm={`Delete webhook ${h.name}?`} action={deleteWebhook.bind(null, h.id)} />
                </div>
              </div>
              {h.recent.length ? (
                <table>
                  <thead><tr><th>When</th><th>Event</th><th>Result</th><th>Tries</th></tr></thead>
                  <tbody>
                    {h.recent.map((d) => (
                      <tr key={d.id}>
                        <td>{fmtDateTime(d.createdAt)}</td>
                        <td>{d.event}</td>
                        <td><span className={`badge ${d.status === 'DELIVERED' ? 'good' : d.status === 'FAILED' ? 'bad' : 'warn'}`}>{d.status.toLowerCase()}</span> {d.responseCode ?? ''} <span className="muted">{d.lastError ?? ''}</span></td>
                        <td>{d.attempts}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : <span className="muted">No deliveries yet.</span>}
            </div>
          ))}
          <ActionForm action={createWebhook} submit="Add webhook" resetOnSuccess>
            <div className="grid2">
              <label>Name<input name="name" required minLength={2} placeholder="Partner EMR" /></label>
              <label>URL (https)<input name="url" type="url" required placeholder="https://partner.example.qa/hooks/clinic" /></label>
            </div>
            <div className="checks">
              {WEBHOOK_EVENTS.filter((e) => e !== 'webhook.test').map((e) => <label key={e}><input type="checkbox" name="events" value={e} defaultChecked /> {e}</label>)}
            </div>
          </ActionForm>
        </div>
      </section>
    </>
  );
}
