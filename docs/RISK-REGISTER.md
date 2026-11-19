# Risk register

Open risks, assumptions and deferred fixes. Add or update a row in the same PR that finds one.

| ID | Area | Risk / gap | Status | Owner | Next step |
|---|---|---|---|---|---|
| R1 | Security headers (SRD 2.4, 5.3) | CSP allows `'unsafe-inline'` scripts. Nonces would turn off Partial Prerendering (option c, decided 2026-11-19). | Accepted for now | Haider to confirm | Try hash-based CSP (experimental SRI) before launch. |
| R2 | Audit log (AUD-01) | App blocks updates/deletes (query, document and bulkWrite hooks), but raw `collection.*` calls bypass Mongoose. The real guarantee is an Atlas role with insert + find only on `auditLog`. | Open | Backend developer | Create the Atlas custom role before staging. |
| R3 | Rate limits (risk A9) | Limits key on the client IP from `X-Forwarded-For`. `TRUST_PROXY_HOPS` is now required (≥1) in staging/production; a wrong value lets attackers fake their IP. | Mitigated | Deploy owner | Set `TRUST_PROXY_HOPS=1` on Vercel; re-check if a CDN is added in front. |
| R4 | Health check | `/api/v1/health` is public and unlimited; during a database outage each call waits up to 5 s for MongoDB. | Accepted | Backend developer | Put the monitor behind Vercel firewall rules or add a short-lived cached status if abused. |
| R5 | SRD wording | RBAC-03 still describes tokens; v1.3 decision #12 uses database sessions. | Open | Haider | Update the SRD when the auth library is chosen. |
| R6 | Auth | `getSessionUser()` is a stub returning `null` until AUTH lands (decision #12: Better Auth or Auth.js). Every non-public endpoint returns 401 until then. | Open | AUTH owner | Replace the stub in the AUTH PR. |
| R7 | Deferred work | `deferAfterResponse` uses `after()`, so a crash loses the task (no retry). | Open | NOTIF owner | Move to Agenda jobs with retries. |
