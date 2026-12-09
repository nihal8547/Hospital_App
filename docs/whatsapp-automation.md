# WhatsApp automation (n8n + Evolution API)

Patients who turn on WhatsApp updates get these messages on the number they log in with:

| Event | When it is sent |
|---|---|
| Appointment confirmed | Right after booking (app, staff portal or EMR) |
| Appointment reminder | Within 24 hours of the visit, at least 1 hour after booking |
| Appointment cancelled | After a cancellation of a real booking (not a reschedule or expired hold) |
| Report ready | When a report is released to the patient (`releasedAt` set) |
| Prescription ready | When a new prescription is saved |

Report-ready and prescription-ready messages, and reminders, wait for 08:00 if they fall between 22:00 and 08:00 Qatar time.

## How it fits together

```
Postgres ──scan──> NotificationOutbox ──claim──> n8n "Hospital · WhatsApp Send Queue" ──> Evolution API ──> WhatsApp
                                         <──result──
Patient replies STOP/START ──> Evolution webhook ──> n8n "Hospital · WhatsApp STOP Replies" ──> API /internal/whatsapp/inbound
```

- The API finds events by scanning the database (`NotificationsService.scan`), so anything that writes appointments, reports or prescriptions (app, portal, EMR import) triggers messages without extra code. Each event is queued once per account (unique `accountId + dedupeKey`).
- n8n calls `POST /internal/whatsapp/claim` every minute. Claimed rows are leased for 10 minutes so two runs never send the same message.
- Failed sends retry after 5 and 10 minutes, then are marked `FAILED`.

## Privacy (Qatar PDPPL, MOPH)

- **Consent first.** Nothing is sent unless the account turned WhatsApp on (`PUT /me/whatsapp {"enabled":true}` from Settings in the app, or replying START). Only events after the opt-in time are messaged. Opt-in and opt-out are audited.
- **STOP works at once.** Replying STOP or turning it off in the app skips everything still queued, and every claim re-checks consent before handing a message out.
- **No clinical detail in WhatsApp.** Messages carry the patient's first name, visit time and branch, and a link. Never test names, values, drug names, doctor specialty or diagnosis. Details open in the app behind login. `messages.spec.ts` and the e2e test check this.
- **n8n keeps no patient data.** Both workflows have "save successful executions" off. Keep it off.
- The Evolution API server and n8n should run in Qatar (or in the hospital's approved cloud region) because they see phone numbers.

## Setup

1. API `.env`:
   - `N8N_INTEGRATION_KEY` — at least 32 characters (`openssl rand -hex 32`).
   - `APP_LINK_BASE` — the app's universal-link domain, e.g. `https://app.yourclinic.qa`.
2. Evolution API: create an instance for the clinic's WhatsApp Business number (e.g. `hospital`) and scan the QR code.
3. n8n, workflow **Hospital · WhatsApp Send Queue**:
   - In **Settings**, set `apiBase` (the API URL) and `instance`.
   - Create the **Hospital API Integration Key** credential (Custom Auth template): header `X-Integration-Key` = the value of `N8N_INTEGRATION_KEY`.
   - Check **Send WhatsApp** uses the Evolution API key credential, then publish.
4. n8n, workflow **Hospital · WhatsApp STOP Replies**: same **Settings** and credential, publish it, then in Evolution set the instance webhook to the workflow's production URL with the `MESSAGES_UPSERT` event.

## API

| Route | Auth | Purpose |
|---|---|---|
| `GET /me/whatsapp` | patient token | Is WhatsApp on? |
| `PUT /me/whatsapp` `{enabled}` | patient token | Turn on (records consent time) or off |
| `POST /internal/whatsapp/claim?limit=20` | `X-Integration-Key` | Scan, then hand out due messages `{messages:[{id, number, text, kind}]}` |
| `POST /internal/whatsapp/messages/:id/result` `{ok, providerId?, error?}` | `X-Integration-Key` | Record a send result |
| `POST /internal/whatsapp/inbound` `{from, text}` | `X-Integration-Key` | STOP/START keywords (English and Arabic) |
