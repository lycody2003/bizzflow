# BizzFlow Security Audit Report

Date: 2026-12-21  
Scope: backend, frontend, MongoDB models and migrations, authentication, payments, uploads, infrastructure configuration, dependencies, and Git metadata.

## Summary

| Metric | Result |
|---|---:|
| Baseline tracked files inventoried | 491 |
| Baseline application source files reviewed (`backend/src`, `frontend/app`, `frontend/server`) | 400 |
| Final application source files | 406 |
| Backend route files / HTTP route registrations inspected | 21 / 117 |
| Data leakage/privacy observations | 7 (4 remediated, 3 residual/informational) |
| Confirmed findings | 30 (2 critical, 8 medium, 20 low) |
| Fixed | 25 (2 critical, 7 medium, 16 low) |
| Unresolved | 5 (1 medium, 4 low) |
| Regression test files added | 9 |
| New regression tests added | 35 |
| Final automated tests | 60 files, 399 tests, all passing |
| Production dependency audit | 0 backend, 0 frontend |
| Actual local-env secret values found in workspace text files | 0 |

No real secret values are reproduced in this report.

## Remediated findings

`Affected file` links below are repository-relative. `npm audit` and the final test/build commands were run on 2026-12-21.

| ID / severity | Finding and affected file(s) | Root cause | Fix implemented | Verification |
|---|---|---|---|---|
| C-01 Critical | Backend production dependency advisories: old `mongoose`/`mongodb` driver, transitive `semver` reaching critical MongoDB driver issues. `backend/package.json`, `backend/package-lock.json` | Locked dependency versions had published critical advisories. | Upgraded `mongoose` to `^9.13.6` (installed 9.13.6; MongoDB driver 7.9.1), ran `npm audit fix`, and adapted three Mongoose type imports to `QueryFilter`. | `npm audit` reports 0 vulnerabilities; backend type-check, 318 tests, and production build pass on Mongoose 9. |
| C-02 Critical | Frontend production/build dependency advisories: Nuxt 4.6.3, Vite 8.3.5, `tar`, `ws`, `minimatch`, etc. `frontend/package.json`, `frontend/package-lock.json` | Stale lockfile and unpatched transitive versions in Nuxt's build/server toolchain. | Updated Nuxt to 4.7.1, Vite to 8.4.4, Vue Router to 5.7.6 and other in-range dependencies; added tested overrides for `tar` 8.1.10, `minimatch` 11.0.19, and `glob` 15.0.9. | `npm audit` reports 0 vulnerabilities; frontend type-check, 81 tests, production build, and built-server header smoke test pass. |
| M-01 Medium | `docker-compose.yml` published an unauthenticated development MongoDB on every host interface. | `ports: "27017:27017"` plus `--bind_ip_all`; no auth configured. | Bound the port to `127.0.0.1:27017` and documented that it is development-only. | `docker compose config --quiet` passes. Residual: the development database still has no authentication, but is no longer host-network reachable. Do not expose this compose file on shared/cloud hosts. |
| M-02 Medium | Registration OTP attempt cap could be raced. `backend/src/services/registration/registration-request.service.ts` | Read-modify-write on `otpAttempts` with `versionKey: false`; concurrent wrong guesses all read the same counter. | Wrong attempts now use an atomic conditional `$inc` with `otpAttempts < 5`; successful verification is an atomic `findOneAndUpdate` transition; OTP comparison uses `timingSafeEqual`. | New concurrent integration test sends 8 wrong guesses: exactly 5 return 400, 3 return 429, stored attempts = 5, and the original OTP remains locked. |
| M-03 Medium | Password change did not revoke existing sessions. `backend/src/services/user/user-account.service.ts`, `backend/src/services/auth/*`, `backend/src/models/*token*` | Password hash changed, but no session generation/version invalidation existed. | Added `tokenVersion` to user/admin access tokens, refresh-token records and models; password change atomically increments the version and revokes all refresh tokens in a transaction; changed staff passwords also increment the version; super-admin seed password reset increments version and revokes refresh tokens. | New integration test proves the old access token and old refresh cookie both return 401 after `/users/me/password`; new login succeeds. Frontend/back-end type-check and full suites pass. |
| M-04 Medium | Schema-declared unique indexes were not ensured (`autoIndex: false` and incomplete migrations). `backend/scripts/migrations/ensure-indexes.ts`, currency model index names, `README.md`, `backend/package.json` | Fresh deployments could omit unique email/owner/role/tenant/idempotency indexes, enabling duplicate records under concurrency. | Added non-destructive `migrate:indexes -- [--test] --dry-run|--execute` to create every declared index for all 28 models; aligned existing currency index names; documented the pre-start step and added it to the production checklist. | `--test --execute` created/verified indexes for all 28 models and exited 0; `--dry-run` succeeds on the normal config. Operator must still run it against the production database before deployment. |
| M-05 Medium | PayWay initiation could bind a payment to a stale sale amount/currency; completion did not re-check the sale total. `backend/src/services/payments/payway-payment.service.ts` | Draft read preceded atomic reservation; the checkout used fields from the stale read. | The reservation-returning document is now authoritative for stored amount/currency and provider checkout; completion requires current sale total and currency to match the confirmed transaction; both `total_amount` and actual `payment_amount` are checked. | New unit tests cover changed locked amount and changed sale total; mismatch moves the payment to `requires_review`; all existing payment/concurrency tests pass. |
| M-06 Medium | Unbounded Decimal exponent/string cause memory/CPU exhaustion. `backend/src/shared/helpers/money.helper.ts`, `sales.validation.ts`, `purchases.validation.ts`, calculation/sales/purchase services | Monetary strings accepted exponent notation and arbitrary precision; `Decimal#toFixed()` could expand a tiny exponent into megabytes. | Added shared money input guard: no exponent notation, max 32 chars, max 1,000,000,000,000, max 6 decimal places; applied at Zod boundaries and in service/calculation paths. | New unit tests reject `1e-10000000`, `1e+1000000`, 100-digit values, and excessive fractional precision while accepting ordinary decimals; full suites pass. |
| M-07 Medium | "Refund" on a PayWay sale only wrote a local ledger row; no provider refund was made, yet the sale could then be cancelled/restocked. `backend/src/services/sales/sales.service.ts` | Refund logic was method-agnostic bookkeeping; configured PayWay refund client was unused. | Reject local refunds for any sale containing a `payway` payment, with a clear instruction to complete the refund in the PayWay portal and reconcile. | New integration test gets 409 for a PayWay-backed sale and confirms no refund rows/amount were written. Full suites pass. Provider-side refund automation remains a product feature gap. |
| L-01 Low | Invoice PDF rendering logged full customer/business DOM text, HTML, and failure details. `backend/src/services/sales/sales-pdf.service.ts` | Debug logging included `bodyText`, `invoiceHTML`, `bodyHTML`, page text, and console contents. | Removed PII/DOM/URL/text snapshots; logs now contain only fixed lifecycle messages and numeric status. | New mocked-Playwright unit test injects console PII and confirms no PII/snapshot appears; all tests pass. |
| L-02 Low | Unit search escaped regex incorrectly, allowing regex syntax errors/ReDoS. `backend/src/services/unit/unit.service.ts` | Character-class escape literal was malformed, unlike other search services. | Replaced with the standard metacharacter escape expression. | New unit test sends `(a+)+$` and proves it is treated literally; no regex match against arbitrary input. |
| L-03 Low | Concurrent subscription checkouts could create multiple pending intents. `backend/src/services/subscription/subscription-billing.service.ts`, `backend/src/models/business.model.ts` | Non-atomic pending-payment check plus `expiresAt` set only after provider response. | Added a validated, short-lived per-business checkout lease with conditional atomic acquisition/release; re-check pending payment under the lease; set expiry at intent creation; clean up and display stale null-expiry pending intents. | New 5-request race test gets exactly one 201 and four 409s, with one payment document; full suites pass. |
| L-04 Low | Credential activation could mark newly saved, unverified credentials active. `business-payment-config.service.ts`, `platform-payment-config.service.ts` | Verification was followed by an unconditional status update; concurrent save replaced credentials. | Activation update now includesthe verified `merchantId` and `encryptedApiKey` in the filter; changed credentials return 409 and require re-verification. | New unit test returns 409 when the compare-and-set update misses; existing activation integration tests pass. |
| L-05 Low | Login leaked existence/registration state through bcrypt timing. `backend/src/services/auth/password.service.ts`, `auth.service.ts`, `superadmin-auth.service.ts` | Unknown accounts skipped bcrypt; known accounts performed cost-12 bcrypt. | Unknown emails now perform an inert cost-12 bcrypt comparison, matching existing-user work. | Existing auth suites pass; timing behavior uses a constant dummy hash. (`/auth/register/request-otp` enumeration remains open as U-02.) |
| L-06 Low | Current-password re-authentication had no rate limit. `backend/src/middlewares/rate-limit.middleware.ts`, `backend/src/routes/v1/user.routes.ts` | `/users/me/password` only had CSRF/auth; no failed re-auth throttling. | Added per-user 5-attempts/15-minute limiter on password change. | Type-check/full suite pass; limiter sits after authentication so it keys by authenticated user ID. |
| L-07 Low | Upload file type was based only on client MIME; no server magic-byte check. `backend/src/shared/helpers/image-file.helper.ts`, three upload middlewares | Multipart MIME can be spoofed; Cloudinary validation was the only content barrier. | Added JPEG/PNG/WebP signature detection and require the declared MIME to match; all three upload paths reject mismatches. | New unit test verifies signatures and rejects HTML/mismatched bytes; backend tests/build pass. |
| L-08 Low | Logout failure cleared local UI state, allowing a reload to sign the user back in via the still-valid HttpOnly refresh cookie. `frontend/app/stores/auth.store.ts`, `auth.service.ts`, superadmin equivalents and UI error display | `try/finally` treated logout as successful even when the API failed. | Local credentials and navigation are now cleared only after a confirmed server logout; failures keep authenticated state and show an accessible error. | Frontend type-check/build/tests pass; changed flow reviewed in diff. |
| L-09 Low | Tenant business profile cache survived logout and could show tenant A data to tenant B in the same tab. `frontend/app/composables/useBusiness.ts`, auth store, three settings views | App-global `useState('business-profile')` was never reset; views skipped reloading when cached state existed. | Added `resetBusinessProfile`, called on login start/failure, session initialization failure, and confirmed logout; settings views now always reload. | Frontend type-check/build/tests pass; UI state path reviewed. |
| L-10 Low | Payment URLs accepted any `https://`/`data:image/` prefix, enabling phishing/third-party image requests. `frontend/app/utils/payment-links.ts`, both PayWay modals | Prefix checks did not parse URLs or constrain hosts/schemes. | Central validators now require HTTPS + PayWay domain suffix for checkout/QR image URLs, restrict raster data URLs, allow only ABA deep-link schemes, reject credentials/ports, and add `referrerpolicy="no-referrer"`. | New 9-case unit test covers official hosts, suffix tricks, userinfo, HTTP, ports, JavaScript/data, and SVG; all pass. |
| L-11 Low | Nuxt HTML had no CSP/frame/referrer/permissions/HSTS headers. `frontend/server/middleware/security-headers.ts`, `frontend/server/utils/security-headers.ts`, `frontend/server/plugins/security-headers.ts`, `nuxt.config.ts` | Nuxt defaults emitted no security headers; `x-powered-by` and source maps were also present. | Added per-response CSP, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, HSTS, COOP; removed `x-powered-by` via Nitro hook; disabled sourcemaps and production devtools. | Built server smoke test returned all headers, no `x-powered-by`, no token markers in SSR HTML; new 3-case header unit test passes; `find .map` now 0 in `.output` and backend dist. |
| L-12 Low | Authenticated API responses could be cached; only invoice PDF set `no-store`. `backend/src/app.ts` | Helmet set headers but no default no-store policy; `/sales/:id/invoice.pdf` set it ad hoc. | API middleware now sets `Cache-Control: no-store, max-age=0`, `Pragma: no-cache`, `Expires: 0` for every API response. | Health integration asserts `cache-control` and security headers; suite passes. |
| L-13 Low | README's super-admin seed example used a literal shared password. `README.md` | Copy-pasteable sample credential was a known value. | Replaced with `"$(openssl rand -base64 32)"` and instructions to store it in a password manager; added history/secret-scan checklist. | Documentation diff reviewed; no credentials printed. |
| L-14 Low | Local `.env` files had `0644` permissions. `backend/.env`, `frontend/.env` (untracked) | Secrets were readable by other local users. | `chmod 600` on both local files. | `stat` reports `-rw-------`; files remain ignored and no values were printed. |
| L-15 Low | Super-admin platform API key input lacked password-manager/saving hardening. `frontend/app/views/superadmin/PaymentIntegrationView.vue` | Missing `autocomplete` hints risked browser/password-manager retention of a merchant secret. | Added `autocomplete="new-password"`, `autocapitalize="off"`, `spellcheck="false"`. | Frontend type-check/build/tests pass; markup diff reviewed. |
| L-16 Low | PayWay verification required/parsed `payment_amount` but only compared `total_amount`. `payway-payment.service.ts`, `subscription-billing.service.ts`, payment tests | Actual paid amount was not required to equal the stored charge. | Both sale and subscription flows now require `payment_amount` and `total_amount` to match the expected amount; test fixtures updated. | New mismatch unit test rejects 12.50 expected vs 10 paid; full payment/subscription suites pass. |

## Unresolved findings and required owner action

| ID / severity | Finding and affected file(s) | Root cause | Required remediation | Status / verification |
|---|---|---|---|---|
| U-01 Medium | A removed business database export remains in public Git history (`backend/product-category-backup-1793802483588.json`, added in `bade9c9`, deleted in `d91d334`). | Normal delete does not remove historical blobs; the public GitHub repository still serves the old blob. Data was product/category records and Cloudinary IDs, not credentials. | Purge the blob from all history with `git filter-repo`/BFG, force-push all refs, ask GitHub Support to purge caches, rotate any exposed business identifiers/asset public IDs if appropriate, then enable secret scanning. | Not performed: history rewrite/force-push is destructive and cannot be done safely without owner authorization. Current-tree ignore patterns and README guidance added. |
| U-02 Low | Registration email enumeration: `POST /auth/register/request-otp` still returns distinct 409 messages for existing accounts/pending requests. `registration-request.service.ts` | Duplicate-email conflict UX reveals whether an account exists. (Verify-OTP's 404 was made generic, and login timing was equalized.) | Return a uniform 200 response and send the same generic email path to the owner; confirm product accepts the UX change. | Not fixed; documented residual. |
| U-03 Low | Staff seat limit can still be exceeded by concurrent staff creation. `backend/src/services/staff/staff.service.ts` | `staffCount >= limit` is checked before create with no seat lock/serializable mutation; a subscription limit is a plan entitlement, not cross-tenant access. | Serialize seat reservations per business (shared lock/counter or transaction conflict on a business seat document) and add a concurrent test. | Not fixed; existing sequential limit test passes. |
| U-04 Low | Login/OTP rate limits remain per-process memory and `trust proxy` is unset. `backend/src/middlewares/rate-limit.middleware.ts`, `backend/src/app.ts` | Multi-instance deployments multiply limits; proxy deployments collapse clients onto the proxy IP or allow spoofed IP trust if misconfigured. | Configure the exact trusted proxy hop and a shared Redis-compatible rate-limit store; monitor/alert on auth failures. | README production checklist now calls this out. Not fixed in code; deployment topology is unknown. |
| U-05 Low | Global Google Fonts CSS import exposes client IP/referrer to a third party and cannot use SRI. `frontend/public/style/main.css` | External stylesheet is loaded on every page. | Self-host font files (or an approved provider-blessed alternative) and tighten CSP to remove Google font/style hosts. | Not fixed; current CSP permits the existing external font hosts. |

## Informational / hardening observations (not counted in 30)

- Unauthenticated `/health` exposes app version, environment, uptime, and timestamp. Existing tests assert this contract; restrict detailed health data in production if fingerprinting matters.
- There is no CI/CD workflow or automated secret scanner in the repository, and no branch-protection/Dependabot evidence in-repo. README now requires history purge and recommends secret scanning. Add gitleaks, dependency audit, tests, type-check, and build gates to CI.
- Twenty-eight tracked `*.backup-*` source files remain. They are not compiled (`include` only matches `*.ts`, filenames end in `.ts.backup-*`), but they retain stale code; archive/delete them separately so existing functionality is not accidentally affected.
- Local development MongoDB still has no authentication. The fixed loopback binding keeps it off non-host interfaces; use authenticated, TLS-protected MongoDB for any shared/cloud deployment.
- CSP allows `'unsafe-inline'` for Nuxt hydration scripts. There is no current unsafe HTML sink (`v-html`, `innerHTML`, `eval`, `new Function` were not found); future XSS defense should move to nonce/hash-based CSP.
- The internal invoice-render page has no auth middleware but only reads a client-populated window payload and makes no API call. `robots.txt` now disallows `/internal/`; keep this route out of public indexes and consider restricting it at the reverse proxy.
- No live PayWay, Cloudinary, or SMTP credentials were used for destructive or production testing. Provider behavior is verified by existing mocks/unit suites; perform a sandbox end-to-end checkout/refund/activation before production rollout.

## Security test and verification results

### Automated suites

- Baseline before changes: backend 40 files / 295 tests; frontend 11 files / 69 tests.
- Final:
  - Backend: **47 files, 318 tests passed** (`npm test`)
  - Frontend: **13 files, 81 tests passed** (`npm test`)
  - Total: **60 files, 399 tests passed**
  - Both `npm run type-check` commands passed.
  - Both `npm run build` commands passed.
  - `npm audit` (production and full trees): backend **0**, frontend **0**.
- New security regression tests (9 files, 35 tests):
  - `backend/tests/integration/auth/password-session-revocation.test.ts`
  - `backend/tests/integration/auth/registration-otp-race.test.ts`
  - `backend/tests/integration/subscription/subscription-checkout-concurrency.test.ts`
  - `backend/tests/unit/helpers/image-file.helper.test.ts`
  - `backend/tests/unit/services/unit/unit.service.test.ts`
  - `backend/tests/unit/validations/money-validation.test.ts`
  - `backend/tests/unit/services/sales/sales-pdf-logging.test.ts`
  - `frontend/tests/unit/utils/payment-links.test.ts`
  - `frontend/tests/unit/server/security-headers.test.ts`
  - Added assertions in existing health, refund, env, payment-config, payment-verification, and payment-initiation tests.

### Verification checks

- Index migration: `npm run migrate:indexes -- --test --execute` reported all 28 models ensured and exited 0; `--dry-run` on normal config completed without changes.
- Compose: `docker compose config --quiet` passed.
- Built frontend smoke test (`127.0.0.1:3103`): HTTP 200; CSP, HSTS, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, Referrer-Policy, Permissions-Policy, COOP present; `x-powered-by` absent; no token markers in SSR HTML.
- Build artifacts: 0 frontend `.map` files, 0 backend production `.map` files, 0 public-bundle credential-key hits.
- Secret checks: 0 actual local `.env` secret values found in workspace text files; tracked-history scan found no credential values, but did find the business export blob (U-01). `.env` files are ignored; `.env.example` contains placeholders only.
- Data-leakage test coverage: existing cross-business sales isolation, staff/deactivated-session access, superadmin/business token separation, payment-config secrecy, unauthorized 401/403 checks and refund/ownership checks all pass. New tests assert password/token fields are omitted from login user JSON and no provider secret enters response DTOs.

### Data leakage/privacy findings

1. **Unresolved:** Historical public Git blob contains business catalogue data (U-01).
2. **Fixed:** Invoice logs contained customer PII/HTML (L-01).
3. **Fixed:** Tenant business-profile state survived logout in the SPA cache (L-09).
4. **Fixed:** Authenticated API responses lacked `no-store` cache protection (L-12).
5. **Fixed:** Unknown-account login timing revealed existence (L-05); registration request enumeration remains (U-02).
6. **Unresolved:** `/health` exposes environment/version/uptime metadata (informational).
7. **Unresolved:** Third-party Google Fonts receive client network metadata (U-05).

## Files changed

Modified tracked files: **70**. New files: **14** (plus this report). All warnings from Mongoose 9 about the deprecated `new` option are non-failing compatibility warnings; no security control was disabled.

Key modified files:

- Backend security core: `backend/src/configs/env.ts`, `backend/src/app.ts`, `backend/src/middlewares/*`, `backend/src/services/auth/*`, `backend/src/services/user/user-account.service.ts`, `backend/src/services/staff/staff.service.ts`, `backend/src/services/registration/registration-request.service.ts`, `backend/src/models/user.model.ts`, `backend/src/models/refresh-token.model.ts`, `backend/src/models/super-admin*.model.ts`.
- Payment/tenant core: `backend/src/services/payments/payway-payment.service.ts`, `business-payment-config.service.ts`, `platform-payment-config.service.ts`, `backend/src/services/subscription/subscription-billing.service.ts`, `backend/src/services/sales/sales.service.ts`, `backend/src/services/sales/sales-calculation.ts`, `backend/src/services/purchases/purchase-calculation.ts`, `backend/src/services/purchases/purchases.service.ts`, `backend/src/services/business/business-logo.service.ts` via upload middleware changes, `backend/src/services/unit/unit.service.ts`, validations, and route rate limit.
- Data/payment configuration: `backend/src/models/business.model.ts`, currency/exchange-rate index names, `backend/package.json`, `backend/package-lock.json`, `backend/tsconfig.build.json`.
- Frontend: `frontend/app/stores/auth.store.ts`, `superadmin-auth.store.ts`, `frontend/app/composables/useBusiness.ts`, auth services, `AppUserMenu.vue`, `superadmin.vue`, `access-denied.vue`, both PayWay modals, settings views, `PaymentIntegrationView.vue`, `frontend/app/utils/payment-links.ts`, `frontend/server/middleware/security-headers.ts`, `frontend/server/utils/security-headers.ts`, `frontend/server/plugins/security-headers.ts`, `frontend/nuxt.config.ts`, `frontend/package.json`, `frontend/package-lock.json`, `frontend/public/robots.txt`.
- Ops/docs: `docker-compose.yml`, `.gitignore`, `README.md`, `backend/.env.example`.
- New backend files: `backend/scripts/migrations/ensure-indexes.ts`, `backend/src/shared/helpers/image-file.helper.ts`, `backend/src/shared/helpers/money.helper.ts`, seven regression tests.
- New frontend files: `frontend/app/utils/payment-links.ts`, three `frontend/server/.../security-headers` files, two regression tests.

## Final risk statement

The source tree is materially safer: tenant checks remain intact, payment ownership and amount integrity are stronger, sessions are revocable, logging no longer records invoice PII, and dependency audits are clean. Before production deployment, the owner must (1) authorize and execute the Git history purge, (2) run the index migration against the production database after a dry-run/backup, (3) set production HTTPS origins and 48+ character secrets, (4) configure trusted proxy and shared rate-limit storage, and (5) run sandbox PayWay/Cloudinary/SMTP end-to-end checks. The remaining low-severity enumeration, seat-race and font-privacy issues should be scheduled with the product/infrastructure backlog.
