# Hospital App

Patient care platform for Qatar. Patients book appointments, see lab results and reports, and check their prescriptions, for themselves and their family. Clinic staff manage schedules and release results.

| Folder | What it is | Stack |
| --- | --- | --- |
| `apps/api` | Backend API | NestJS 12, Prisma 7, PostgreSQL 16 |
| `apps/mobile` | Patient app (iOS and Android) | Expo SDK 58, Expo Router, TanStack Query |
| `apps/portal` | Staff and doctor web portal | Next.js 16 (server components and server actions) |
| `packages/shared` | Request schemas and types shared by all apps | TypeScript, Zod |

## What works today

**Patient app** (follows the design: Home, Doctors, Labs, Medicines, Profile tabs; English and Arabic with right-to-left layout; Inter and IBM Plex Sans Arabic; the only animation is a short fade on text)

- **Sign in** with a Qatar mobile number and a 6-digit SMS code (in development the code prints in the API log). "Continue with QID" (Tawtheeq) is shown as coming soon.
- **Home** in one request: next appointment, today's doses with tick-off, latest lab value with a mini trend, unread notifications, quick actions.
- **Doctors**: search by name, specialty or area; rating, experience, fee in QAR and next free time.
- **Booking**: In clinic or Video, 14 days of times in Qatar time, the time is held for 5 minutes, then **payment** with Apple Pay, Qatar debit (NAPS / Himyan), credit card or pay at clinic. Payments are a **mock** for now. Confirmation shows a booking reference like `QA-48213`. Free cancel or change of time up to 24 hours before; paid bookings are refunded on cancel. Double booking is impossible, even when two people tap the same time at once.
- **Labs**: Recent, By test and Reports tabs; values with normal range bars and flags; a banner when results are out of range; trend chart with the doctor's note. Patients only see results after a doctor releases them.
- **Medicines**: today's doses ring, tick-off per dose, active and past prescriptions, refill requests.
- **Family profiles**: one account manages family members; switch with one tap.
- **Notifications** with filters, Today / Earlier and "Mark all read". **WhatsApp reminders** switch appears in Profile when the WhatsApp service is running.

**Staff portal**

- Today's schedule with check-in, complete and no-show.
- Results waiting for a doctor: review values, add a note, release to the patient (the patient is notified).
- Add a lab result by hand, patient search, refill approvals, open bookable slots for each doctor.
- **EMR import** (admin; lab staff can post HL7): upload or paste a FHIR R4 bundle, paste HL7 v2 ORU^R01 lab messages, or pull one patient's record from a connected FHIR server by QID or MRN. Import history shows what came in and what was skipped.
- **Integrations** (admin): connect other EMRs by API (API key, token, password or OAuth2) with on-demand or scheduled sync, receive their signed webhooks, issue API keys so other systems can read from us (FHIR R4), and send them signed webhooks.

**Backend does the work**: the apps only display what the API returns. Search is debounced, data is cached for a minute, nothing refetches on focus, and each mutation refreshes only what it changed.

Not built yet: real payments (SADAD / QPay), real SMS, push notifications, video calls, PDF reports, Tawtheeq sign-in.

## Run it locally

You need Node 22, pnpm 10 and PostgreSQL 16 (or Docker).

```bash
pnpm install
pnpm db:up                      # starts Postgres and Redis in Docker (or use your own Postgres)
cp apps/api/.env.example apps/api/.env   # then set JWT_SECRET (32+ chars) and OTP_PEPPER
pnpm --filter @hospital/shared build
cd apps/api
pnpm exec prisma migrate deploy # creates the tables
pnpm db:seed                    # 4 clinics, 4 doctors, 2 weeks of slots, a demo family, staff users
pnpm start:dev                  # API on http://localhost:3000
```

Log in with the demo number `+974 55000001`; the code appears in the API log.

Staff portal (in another terminal):

```bash
cd apps/portal
cp .env.example .env.local
pnpm dev --port 3100            # http://localhost:3100
```

Demo staff: `admin@clinic.local`, `saleh@clinic.local` (doctor), `lab@clinic.local`, `desk@clinic.local`, password from `SEED_STAFF_PASSWORD` in `apps/api/.env`.

### Connecting another EMR

In the portal, **Integrations** connects other EMR, lab and hospital systems both ways: pull from their FHIR API (on demand or hourly/daily sync), receive their signed webhooks (FHIR or HL7), give them an API key to read from us, and send them signed webhook notices. Set `INTEGRATION_ENCRYPTION_KEY` and `PUBLIC_API_URL` in `apps/api/.env` first. Details: [docs/emr-integrations.md](docs/emr-integrations.md).

## Tests

```bash
cd apps/api
pnpm test        # unit tests
pnpm test:e2e    # API tests against the database in DATABASE_URL
```

CI runs lint, type checks, unit and e2e tests, and the portal build on every pull request.

## Data and privacy

Health data is special-nature personal data under Qatar's PDPPL (Law No. 13 of 2016). Production must run in a Qatar cloud region (Google Cloud Doha or Azure Qatar Central), and patient data must not leave Qatar. See [SECURITY.md](SECURITY.md).
