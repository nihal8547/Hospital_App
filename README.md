# Hospital App

Patient care platform for Qatar. Patients book appointments, see lab results and reports, and check their prescriptions, for themselves and their family. Clinic staff manage schedules and release results.

| Folder | What it is | Stack |
| --- | --- | --- |
| `apps/api` | Backend API | NestJS 12, Prisma 7, PostgreSQL 16 |
| `apps/mobile` | Patient app (iOS and Android) | Expo SDK 58, Expo Router, TanStack Query |
| `apps/portal` | Staff and doctor web portal (placeholder) | Next.js 16 |
| `packages/shared` | Request schemas and types shared by all apps | TypeScript, Zod |

## What works today

- **Login** with a Qatar mobile number and a 6-digit SMS code. Codes are stored hashed, expire in 5 minutes, allow 5 tries, and can be used once. In development the code prints in the API log.
- **Profiles**: one account can manage its own profile and family members (children, parents).
- **Booking**: list doctors by specialty, see free times for the next 7 days in Qatar time, hold a time for 5 minutes, confirm with "pay at clinic" or "insurance", cancel up to 2 hours before. A database index makes double-booking impossible, even when two people tap the same time at once.
- **Results**: patients see only reports that have been released; each value shows its normal range and a flag, and tapping a value shows its history.
- **Medicines**: current and past prescriptions.
- **Audit**: every read of results or prescriptions is written to the `AuditEvent` table.
- **Arabic and English**, following the phone's language, with right-to-left layout.

Not built yet: online payment (SADAD), staff portal sign-in and screens, lab/HIS integration, push notifications, real SMS sending, video consults.

## Run it locally

You need Node 22, pnpm 10 and PostgreSQL 16 (or Docker).

```bash
pnpm install
pnpm db:up                      # starts Postgres and Redis in Docker (or use your own Postgres)
cp apps/api/.env.example apps/api/.env   # then set JWT_SECRET (32+ chars) and OTP_PEPPER
pnpm --filter @hospital/shared build
cd apps/api
pnpm exec prisma migrate dev    # creates the tables
pnpm db:seed                    # demo clinic, 3 doctors, a week of slots, a demo patient
pnpm start:dev                  # API on http://localhost:3000
```

Log in with the demo number `+974 55000001`; the code appears in the API log.

Mobile app (in another terminal):

```bash
cd apps/mobile
cp .env.example .env            # set EXPO_PUBLIC_API_URL to your computer's LAN IP
pnpm start                      # scan the QR code with Expo Go
```

Face ID / fingerprint unlock needs a development build (`npx expo run:ios` or `npx eas-cli build --profile development`).

## Tests

```bash
cd apps/api
pnpm test        # unit tests
pnpm test:e2e    # API tests against the database in DATABASE_URL
```

CI runs lint, type checks, unit and e2e tests, and the portal build on every pull request.

## Data and privacy

Health data is special-nature personal data under Qatar's PDPPL (Law No. 13 of 2016). Production must run in a Qatar cloud region (Google Cloud Doha or Azure Qatar Central), and patient data must not leave Qatar. See [SECURITY.md](SECURITY.md).
