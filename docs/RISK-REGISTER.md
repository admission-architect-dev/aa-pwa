# Risk register

Open risks, assumptions and deferred fixes. Add or update a row in the same PR that finds one.

| ID | Area | Risk / gap | Status | Owner | Next step |
|---|---|---|---|---|---|
| R1 | Security headers (SRD 2.4, 5.3) | CSP allows `'unsafe-inline'` scripts. Nonces would turn off Partial Prerendering (option c, decided 2026-11-19). | Accepted for now | Haider to confirm | Try hash-based CSP (experimental SRI) before launch. |
| R2 | Audit log (AUD-01) | App blocks updates/deletes (query, document and bulkWrite hooks), but raw `collection.*` calls bypass Mongoose. The real guarantee is an Atlas role with insert + find only on `auditLog`. | Open | Backend developer | Create the Atlas custom role before staging. |
| R3 | Rate limits (risk A9) | Limits key on the client IP from `X-Forwarded-For`. `TRUST_PROXY_HOPS` is now required (≥1) in staging/production; a wrong value lets attackers fake their IP. | Mitigated | Deploy owner | Set `TRUST_PROXY_HOPS=1` on Vercel; re-check if a CDN is added in front. |
| R4 | Health check | `/api/v1/health` is public and unlimited; during a database outage each call waits up to 5 s for MongoDB. | Accepted | Backend developer | Put the monitor behind Vercel firewall rules or add a short-lived cached status if abused. |
| R5 | SRD wording | RBAC-03 still describes tokens; v1.3 decision #12 uses database sessions. | Open | Haider | Update the SRD when the auth library is chosen. |
| R6 | Auth | `getSessionUser()` was a stub until AUTH. Now reads Better Auth database sessions (AUTH branch 1). | Closed | — | — |
| R7 | Deferred work | `deferAfterResponse` uses `after()`, so a crash loses the task (no retry). | Open | NOTIF owner | Move to Agenda jobs with retries. |
| R8 | Database indexes | Better Auth's MongoDB adapter creates no indexes. We declare them (unique `users.email`, `sessions.token`, `accounts` provider+id, TTLs) and they build automatically in development/test, but `autoIndex` is off in production. | Open | Backend developer | Add an index-sync step to the deploy before staging (`syncIndexes` on every model). |
| R9 | Sessions (SRD 4.1 step 3) | Better Auth stores session tokens unhashed in `sessions.token`; the SRD asks for hashed. Not configurable. Anyone who can read the database can use live sessions. | Accepted, needs Haider | Haider | Accept with Atlas least-privilege access, or patch/wrap the adapter later. |
| R10 | TOTP (SRD 3.2) | Better Auth's two-factor plugin stores backup codes encrypted (reversible), the SRD asks for hashed. | Open | AUTH branch 4 | Decide in branch 4: accept, or our own hashed backup codes. |
| R11 | SRD wording | AUTH-01's acceptance test expects 422 for invalid sign-up, but Appendix B maps VALIDATION_FAILED to 400. Code uses 400. Apple sign-in (requested 2026-11-19) and the meaning of "staff" (now: Mentor, Content Editor, Admin, Super Admin) are not in the SRD. | Open | Haider | Update the SRD. |
| R12 | Legal | `/terms` and `/privacy` pages don't exist yet (sign-up links to them) and `CURRENT_TERMS_VERSION` is a placeholder. Launch blocker: users must be able to read what they accept. | Open | Uniserv / content | Publish the pages and set the real version in `src/config/legal.ts`. |
| R13 | Auth limits | Not set by the SRD, chosen as safety defaults [TBC]: sign-up 10 per IP per hour, resend 10 per IP per hour, verify 20 per IP per 15 min. Lockout uses fixed 15-minute windows, so up to ~8 failures can straddle a window edge before the lock. | Open | Haider | Confirm the numbers. |
| R14 | Supply chain | Better Auth publishes security advisories often (6 on 2026-11-03). Pinned to 1.7.16, which has every published fix. | Open | AUTH owner | Watch its advisories; upgrade deliberately after reading the changelog. |
| R15 | Sessions | Staff 8-hour sessions and the 30-minute admin idle timeout aren't built yet (AUTH branch 2); every session is 30 days. Low risk now: staff can't sign up and Admin/Super Admin are refused until TOTP. | Open | AUTH branch 2 | Build in branch 2. |
| R16 | Sessions (SRD 4.1 sliding) | When the database session slides (daily), the refreshed cookie from Better Auth isn't written back by page renders, so the browser cookie still expires 30 days after log-in. | Open | AUTH branch 2 | Refresh the cookie in `proxy.ts` or a Server Action in branch 2. |
| R17 | Origins | Better Auth's `trustedOrigins` is only `APP_URL`; preview deployments on another host may fail sign-in. | Open | Deploy owner | Add preview origins via env when previews are set up. |
| R18 | Enumeration | New sign-ups do two more database writes than existing-email sign-ups, a small timing difference. | Accepted | Haider | Revisit if the SRD wants the ±100 ms rule (AUTH-07) for sign-up too. |
