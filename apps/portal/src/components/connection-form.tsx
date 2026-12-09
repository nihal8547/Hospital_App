'use client';

import type { EmrConnectionDto } from '@hospital/shared';
import { useState } from 'react';
import type { ActionState } from '@/app/actions';
import { ActionForm } from './forms';

const AUTH = [
  { v: 'NONE', l: 'No sign-in' },
  { v: 'API_KEY', l: 'API key in a header' },
  { v: 'BEARER', l: 'Bearer token' },
  { v: 'BASIC', l: 'Username and password' },
  { v: 'OAUTH2_CLIENT_CREDENTIALS', l: 'OAuth2 (client credentials / SMART backend)' },
];

export function ConnectionForm({ action, c }: { action: (s: ActionState, f: FormData) => Promise<ActionState>; c?: EmrConnectionDto }) {
  const [auth, setAuth] = useState(c?.authType ?? 'NONE');
  const secretLabel = { NONE: '', API_KEY: 'API key', BEARER: 'Token', BASIC: 'Password', OAUTH2_CLIENT_CREDENTIALS: 'Client secret' }[auth];
  return (
    <ActionForm action={action} submit="Save connection">
      <div className="grid2">
        <label>Name<input name="name" required minLength={2} defaultValue={c?.name} placeholder="HMC Cerner" /></label>
        <label>Short name (used as the source)<input name="slug" required pattern="[a-z0-9\-]{2,32}" defaultValue={c?.slug} placeholder="hmc" /></label>
      </div>
      <label>
        FHIR R4 base URL (leave empty if this system only sends to us by webhook)
        <input name="baseUrl" type="url" defaultValue={c?.baseUrl ?? ''} placeholder="https://fhir.example.qa/r4" />
      </label>

      <h2>Sign-in to their API</h2>
      <label>
        Type
        <select name="authType" value={auth} onChange={(e) => setAuth(e.target.value as typeof auth)}>
          {AUTH.map((a) => <option key={a.v} value={a.v}>{a.l}</option>)}
        </select>
      </label>
      <div className="grid2">
        {auth === 'API_KEY' ? <label>Header name<input name="authHeader" required defaultValue={c?.authHeader ?? 'X-API-Key'} /></label> : null}
        {auth === 'BASIC' || auth === 'OAUTH2_CLIENT_CREDENTIALS' ? (
          <label>{auth === 'BASIC' ? 'Username' : 'Client id'}<input name="authUser" required defaultValue={c?.authUser ?? ''} autoComplete="off" /></label>
        ) : null}
        {auth !== 'NONE' ? (
          <label>
            {secretLabel} {c?.hasSecret ? '(saved; leave empty to keep it)' : ''}
            <input name="authSecret" type="password" autoComplete="new-password" required={!c?.hasSecret} />
          </label>
        ) : null}
        {auth === 'OAUTH2_CLIENT_CREDENTIALS' ? (
          <>
            <label>Token URL<input name="tokenUrl" type="url" required defaultValue={c?.tokenUrl ?? ''} /></label>
            <label>Scope (optional)<input name="scope" defaultValue={c?.scope ?? ''} placeholder="system/*.read" /></label>
          </>
        ) : null}
      </div>

      <h2>How data comes in</h2>
      <label>
        Automatic sync (pulls new and changed patients, results and prescriptions)
        <select name="syncSchedule" defaultValue={c?.syncSchedule ?? 'MANUAL'}>
          <option value="MANUAL">Off: pull by hand only</option>
          <option value="HOURLY">Every hour</option>
          <option value="DAILY">Every day</option>
        </select>
      </label>
      <div className="checks">
        <label><input type="checkbox" name="inboundEnabled" defaultChecked={c?.inboundEnabled} /> They can also send data to us by webhook</label>
        <label><input type="checkbox" name="active" defaultChecked={c?.active ?? true} /> Active</label>
      </div>
    </ActionForm>
  );
}
