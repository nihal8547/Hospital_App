# Security and privacy notes

These are the rules the code follows today, and the work still needed before real patient data is used.

## In place

- OTP codes are stored as HMAC-SHA256 hashes with a server-side pepper; 5-minute expiry, 5 attempts, single use, 3 requests per 10 minutes per number.
- JWT access tokens (HS256, 1 hour) carry only the account id. The mobile app keeps the token in the iOS Keychain / Android Keystore (`expo-secure-store`, this-device-only) and asks for Face ID or fingerprint when it opens.
- Every patient endpoint checks that the account is linked to that patient and answers 404 otherwise, so ids cannot be probed.
- Reports are hidden until released; reports marked entered-in-error are never shown.
- Reads of reports, trends and prescriptions write an `AuditEvent`.
- Request bodies and queries are validated with Zod; global rate limit of 120 requests per minute per client, 10 per minute on login.
- The mobile app keeps health data in memory only (no persisted query cache), and Android backups are off.
- No third-party analytics or telemetry SDKs.
- API answers carry `Cache-Control: no-store`, security headers come from helmet, and `X-Powered-By` is off.
- Staff sign in with email and password (scrypt hashes). Staff tokens (8 hours) are checked against the database on every request, so a deactivated user is locked out at once. Each staff route lists the roles allowed; failed logins are audited and limited to 5 per minute.
- The staff portal calls the API only from its server. The token sits in an httpOnly, SameSite=strict cookie; the browser never sees it. Portal pages send `no-store`, `X-Frame-Options: DENY` and `Referrer-Policy: no-referrer`.
- Staff screens show only the last 4 digits of a QID. Staff searches and list views are audited.
- Linking an app account to an existing clinic record needs the QID, date of birth and the phone number on the record to all match; otherwise the patient is sent to the front desk.
- EMR integrations (see docs/emr-integrations.md): secrets for other systems are AES-256-GCM encrypted with `INTEGRATION_ENCRYPTION_KEY` and never returned; our API keys are stored as SHA-256 hashes. Outgoing calls are https only, must resolve to public addresses, follow no redirects, time out after 15 s and stop at 10 MB. Webhooks both ways are HMAC-SHA256 signed with a 5-minute replay window. Only released results leave through the external API, and webhook notices carry ids and links only. Imported results stay hidden until a doctor releases them.
- Payments are a mock (`MOCK-` references). Production refuses to start a mock charge unless `ALLOW_MOCK_PAYMENTS=true`.

## Before production

- [ ] Host in a Qatar region only; database, backups and logs included.
- [ ] Get PDPPL approval for processing health data; publish Arabic and English privacy notices and consent text.
- [ ] Encrypt QID and phone numbers at the column level with keys in Cloud KMS.
- [ ] Replace the console SMS sender with an approved Qatar SMS provider.
- [ ] Add refresh tokens and token revocation, or move patient login to Keycloak.
- [ ] Add MFA to staff sign-in (or move staff to Keycloak with MFA).
- [ ] Replace the mock payment gateway with SADAD / QPay; never store card data.
- [ ] Block screenshots on result screens and add jailbreak/root detection.
- [ ] Re-check the DNS answer at connect time (pin the resolved IP) to close DNS-rebinding gaps in the outgoing-call guard.
- [ ] Independent penetration test.
