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

## Before production

- [ ] Host in a Qatar region only; database, backups and logs included.
- [ ] Get PDPPL approval for processing health data; publish Arabic and English privacy notices and consent text.
- [ ] Encrypt QID and phone numbers at the column level with keys in Cloud KMS.
- [ ] Replace the console SMS sender with an approved Qatar SMS provider.
- [ ] Add refresh tokens and token revocation, or move patient login to Keycloak.
- [ ] Staff sign-in with MFA and role-based access for the portal.
- [ ] Block screenshots on result screens and add jailbreak/root detection.
- [ ] Independent penetration test.
