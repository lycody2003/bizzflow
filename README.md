<div align="center">
  <img src="frontend/public/bizzflow-icon.png" alt="BizzFlow logo" width="96" />
  <h1>BizzFlow</h1>
  <p><strong>SaaS Point of Sale &amp; Business Management Platform</strong></p>
  <p>Sales · Inventory · Purchases · Customers · Reports · Staff permissions · Subscriptions</p>
</div>

---

BizzFlow is a multi-tenant SaaS point-of-sale and business management platform for small and growing businesses. Each business gets its own workspace for selling, managing stock, purchasing stock, tracking customers, reading reports, managing staff, and handling a subscription plan.

The project is split into two applications:

- **Backend** — Express 5 + TypeScript REST API backed by MongoDB
- **Frontend** — Nuxt 4 + Vue 3 application for business users and the separate BizzFlow Super Admin console

---

## Contents

- [Features](#features)
- [Tech stack](#tech-stack)
- [Architecture](#architecture)
- [Repository structure](#repository-structure)
- [Getting started](#getting-started)
- [Environment configuration](#environment-configuration)
- [Roles, permissions & subscription gating](#roles-permissions--subscription-gating)
- [Subscription & KHQR billing](#subscription--khqr-billing)
- [Payments and invoicing](#payments-and-invoicing)
- [API overview](#api-overview)
- [Data model](#data-model)
- [Frontend overview](#frontend-overview)
- [Scripts reference](#scripts-reference)
- [Testing](#testing)
- [Production build](#production-build)
- [Security notes](#security-notes)
- [Troubleshooting](#troubleshooting)

---

## Features

### Point of Sale (POS)

- Create and edit draft sales
- Complete sales and record payments
- Collect customer payments with cash or ABA PayWay KHQR
- Verify, cancel, and refund PayWay payments
- Cancel completed sales
- Download an invoice PDF for a sale
- Track sale line items, discounts, totals, and payment state

### Products & catalogue

- Product management with categories
- Product variants and SKU handling
- Product images via Cloudinary
- Product categories
- Units of measure

### Inventory

- Real-time inventory balances
- Stock movement history
- Manual stock adjustments
- Stock updates from sales and completed purchases

### Purchases

- Create and manage supplier purchases
- Complete purchases to receive stock
- Record supplier payments
- Cancel purchases and reverse stock where applicable
- Purchase history and details

### Customers

- Customer records with generated customer codes
- Customer contact details and lookups
- Activate/deactivate customers

### Dashboard & reports

- Business dashboard overview
- Period comparisons and recent activity
- Sales, purchase, profit, and inventory reports

### Staff, roles & permissions

- Business owner account with access to settings
- Staff accounts with role-based access
- Custom business roles built from a platform-defined permission catalog
- 31 granular permission keys across 10 modules
- Staff seat limits enforced by the active subscription plan
- Owner-only settings for business profile, payment integration, staff, roles, units, and currency
- Staff self-registration through a business invite link with email OTP verification
- Owner or Super Admin approval queue for staff join requests
- Super Admin review of new business registrations

### Subscriptions & billing

- Owner-only Subscription portal at `/subscription`
- Available plan catalogue with price, billing cycle, modules, and staff limit
- Self-service subscription checkout with **ABA PayWay KHQR**
- Monthly and yearly plans in USD or KHR
- Automatic plan activation after a confirmed payment
- Renewals extend the existing plan end date
- Payment history and pending payment resume
- Cancel a pending payment and close its QR at PayWay
- Super Admin plan management and manual subscription assignment

### Super Admin console

Separate authentication and console at `/superadmin/login` for platform administrators:

- Platform overview metrics
- Subscription plan management
- Business listing and metadata inspection
- Manual subscription assignment and updates
- Platform-level PayWay configuration for subscription payments
- Module catalogue
- Registration Requests queue for reviewing new business sign-ups and staff join requests

Super Admin access is intentionally limited to business metadata and billing administration. It does not expose a business's sales, products, customers, inventory, or other operational data.

### Accounts & security

- Email-OTP two-step verification during business registration
- Pending registration approval by a business owner or Super Admin before first login
- Automatic approval / rejection emails to applicants
- Business login
- JWT access tokens and rotating refresh-token cookies
- Separate authentication for business users and Super Admins
- CSRF protection for state-changing requests
- Request validation with Zod
- Helmet security headers
- Rate limits for login, OTP requests/verification, refresh, and CSRF token endpoints
- Tenant scoping by `businessId`

---

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | Nuxt 4, Vue 3, Vue Router, reactive auth stores, TypeScript, SCSS |
| UI icons / charts | Lucide, Chart.js, vue-chartjs |
| Barcode / invoice | `bwip-js`, server-generated invoice PDF flow |
| Backend | Node.js, Express 5, TypeScript |
| Database | MongoDB 8 with Mongoose |
| Validation | Zod |
| Auth | JWT, refresh cookies, bcrypt, CSRF tokens |
| File storage | Cloudinary |
| Email | Nodemailer over SMTP (registration OTP + approval notices) |
| Payments | ABA PayWay KHQR (sandbox and production) |
| Testing | Vitest, Supertest, Vue Test Utils, happy-dom |
| Local database | Docker Compose (MongoDB replica set `rs0`) |

---

## Architecture

```mermaid
flowchart LR
    B[Browser] --> F[Nuxt 4 Frontend]
    F --> A[Express REST API]
    A --> M[(MongoDB replica set)]
    A --> C[Cloudinary]
    A --> P[ABA PayWay]
    SA[Super Admin Console] --> F
```

Key architectural points:

- The frontend lives in `frontend/` and calls the API at `NUXT_PUBLIC_API_BASE`.
- The backend lives in `backend/` and exposes routes under `/api/v1` by default.
- Business data is tenant-scoped. Authenticated business requests carry a `businessId` context.
- Authentication uses a short-lived Bearer access token and an HTTP-only refresh-token cookie.
- State-changing requests require a CSRF token from `/api/v1/csrf/token`, sent in both the `csrfToken` cookie and the `x-csrf-token` header.
- Subscription access is enforced by the API, not only by the UI.
- Super Admin authentication is a completely separate token system from business-user authentication.

---

## Repository structure

```text
bizzflow/
├── backend/
│   ├── src/
│   │   ├── configs/          # env, database, cookie configuration
│   │   ├── controllers/v1/   # HTTP handlers
│   │   ├── middlewares/      # auth, permission, CSRF, validation, rate limits
│   │   ├── models/           # Mongoose schemas
│   │   ├── routes/v1/        # REST route definitions
│   │   ├── services/         # business logic
│   │   ├── shared/           # constants, helpers, types, errors
│   │   ├── validations/      # Zod request schemas
│   │   ├── app.ts            # Express app setup and route mounts
│   │   └── server.ts         # HTTP server bootstrap
│   ├── scripts/              # migrations and seed scripts
│   ├── tests/
│   │   ├── unit/
│   │   └── integration/
│   ├── .env.example
│   ├── package.json
│   └── tsconfig.json
├── frontend/
│   ├── app/
│   │   ├── components/
│   │   ├── composables/
│   │   ├── layouts/
│   │   ├── middleware/
│   │   ├── pages/
│   │   ├── plugins/
│   │   ├── repositories/
│   │   ├── services/
│   │   ├── stores/
│   │   ├── types/
│   │   └── views/
│   ├── public/
│   ├── tests/
│   ├── nuxt.config.ts
│   └── package.json
├── docker-compose.yml        # MongoDB replica set for local development
└── README.md
```

There is no root `package.json`. Install and run the backend and frontend separately.

---

## Getting started

### Prerequisites

- Node.js 20+ (LTS recommended)
- npm
- MongoDB 8 replica set, or Docker Desktop / Docker Engine with Compose
- A Cloudinary account (required by backend environment validation)
- ABA PayWay sandbox credentials for testing payments

### 1. Start MongoDB

The repository includes a Compose setup for MongoDB with a single-node replica set named `rs0`.

```bash
docker compose up -d
docker compose ps
```

MongoDB is available at `mongodb://localhost:27017`. The API uses MongoDB transactions for some workflows, so a replica set is required. If you run MongoDB outside Docker, configure a replica set yourself.

### 2. Configure and start the backend

```bash
cd backend
npm install
cp .env.example .env
```

Edit `backend/.env` and fill in the required values. At minimum, set:

- `MONGODB_URI` and `MONGODB_DATABASE`
- `JWT_ACCESS_SECRET` and `CSRF_SECRET` (at least 32 characters each)
- `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`
- `PAYMENT_CREDENTIAL_ENCRYPTION_KEY` if you enable PayWay

Use `MONGODB_TEST_DATABASE=bizzflow_test` for tests and never point it at the live database.

Start the development server:

```bash
npm run dev
```

Useful local URLs:

- API root: `http://localhost:5050/api/v1`
- Health check: `http://localhost:5050/api/v1/health`

### 3. Configure and start the frontend

Create `frontend/.env`:

```env
NUXT_PUBLIC_API_BASE=http://localhost:5050/api/v1
```

Then install and run:

```bash
cd frontend
npm install
npm run dev
```

Open:

- Business app: `http://localhost:3003`
- Super Admin console: `http://localhost:3003/superadmin/login`

### 4. Seed the first Super Admin

Run this from `backend/`:

```bash
npm run seed:superadmin -- \
  --email superadmin@example.com \
  --password 'UseAStrongPassword123!' \
  --firstName BizzFlow \
  --lastName Admin
```

Notes:

- If the email already exists, the command updates its name, password, and status to active.
- Use `--test` to seed the test database.
- Passwords must be 8–72 characters.

### 5. Complete first-time platform setup

Before inviting business owners to use the app:

1. Sign in at `/superadmin/login` with the seeded Super Admin account.
2. Create at least one active **Subscription Plan** at `/superadmin/plans`.
3. Open `/superadmin/payment-integration`, enter your platform PayWay merchant ID and API key, then verify and activate the configuration.
4. A business owner can now register at `/auth/register`. They must verify a 6-digit email OTP, then a Super Admin approves the application in **Super Admin → Registration Requests**.

When a business has active staff roles, the owner can open **Settings → Access Requests** and copy a staff invite link. A staff applicant verifies their email with an OTP and chooses a requested role. The business owner or a Super Admin approves the request; BizzFlow creates the account and emails the applicant. New business owners should be approved by a Super Admin.

A business without an active subscription is gated: the owner can only access `/subscription` until a plan is active, and staff see a subscription-required access-denied page. The owner can pay through KHQR, or a Super Admin can assign a plan from the Businesses page.

---

## Environment configuration

### Backend (`backend/.env`)

| Variable | Required | Default / notes |
|---|---|---|
| `APP_NAME` | No | `BizzFlow` |
| `APP_VERSION` | No | `1.0.0` |
| `NODE_ENV` | No | `development`; use `production` for deployments |
| `PORT` | No | `5050` |
| `API_PREFIX` | No | `/api` |
| `API_VERSION` | No | `v1` |
| `MONGODB_URI` | Yes | MongoDB connection string |
| `MONGODB_DATABASE` | No | `bizzflow` |
| `MONGODB_TEST_DATABASE` | Recommended | `bizzflow_test` — used by tests |
| `CORS_ORIGIN` | No | `http://localhost:3003` |
| `FRONTEND_URL` | No | `http://localhost:3003` |
| `JWT_ACCESS_SECRET` | Yes | At least 32 characters |
| `JWT_ACCESS_EXPIRES_IN` | No | `15m` |
| `JWT_REFRESH_EXPIRES_IN_DAYS` | No | `7` |
| `JWT_REFRESH_EXPIRES_IN_MINUTES` | No | `2` |
| `CSRF_SECRET` | Yes | At least 32 characters |
| `CLOUDINARY_CLOUD_NAME` | Yes | Cloudinary cloud name |
| `CLOUDINARY_API_KEY` | Yes | Cloudinary API key |
| `CLOUDINARY_API_SECRET` | Yes | Cloudinary API secret |
| `SMTP_HOST` | Yes | SMTP mail server host |
| `SMTP_PORT` | Yes | SMTP mail server port (`587` for Gmail STARTTLS) |
| `SMTP_USER` | Yes | Sender mailbox / SMTP username |
| `SMTP_PASS` | Yes | SMTP password or app password |
| `PAYWAY_ENABLED` | No | `false`; set `true` to enable PayWay |
| `PAYWAY_ENVIRONMENT` | No | `sandbox` or `production` |
| `PAYWAY_SANDBOX_BASE_URL` | No | Defaults to ABA PayWay sandbox |
| `PAYWAY_PRODUCTION_BASE_URL` | Production | Required when using production PayWay |
| `PAYMENT_CREDENTIAL_ENCRYPTION_KEY` | For PayWay | **64-character hex** string (32 bytes) |
| PayWay endpoint paths | No | See `backend/.env.example` |

Example required values:

```env
NODE_ENV=development
PORT=5050
MONGODB_URI=mongodb://localhost:27017/bizzflow?replicaSet=rs0
MONGODB_DATABASE=bizzflow
MONGODB_TEST_DATABASE=bizzflow_test
CORS_ORIGIN=http://localhost:3003
JWT_ACCESS_SECRET=<at-least-32-random-characters>
CSRF_SECRET=<at-least-32-random-characters>
CLOUDINARY_CLOUD_NAME=your-cloud
CLOUDINARY_API_KEY=your-key
CLOUDINARY_API_SECRET=your-secret
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your-email@gmail.com
SMTP_PASS=your-16-character-app-password
PAYWAY_ENABLED=true
PAYWAY_ENVIRONMENT=sandbox
PAYMENT_CREDENTIAL_ENCRYPTION_KEY=<64-hex-character-key>
```

Generate random values with a command such as `openssl rand -hex 32`.

`PAYMENT_CREDENTIAL_ENCRYPTION_KEY` must be a 64-character hexadecimal value. Business PayWay credentials and the platform subscription PayWay credentials are stored encrypted in MongoDB and are never returned to the browser.

### Frontend (`frontend/.env`)

| Variable | Default | Purpose |
|---|---|---|
| `NUXT_PUBLIC_API_BASE` | `http://localhost:5050/api/v1` | Base URL of the BizzFlow API |

`backend/.env` and `frontend/.env` are git-ignored. Keep only `.env.example` committed.

### PayWay configuration notes

- `PAYWAY_ENABLED` is the global PayWay switch.
- `PAYWAY_ENVIRONMENT` selects the platform subscription checkout environment.
- Each business configures its own merchant credentials under **Settings → Payment Integration**.
- Subscription payments use a separate **platform-level** PayWay merchant configured under **Super Admin → Payment Integration**.
- Do not copy a business's PayWay credentials into the platform subscription config without authorization.
- Every PayWay configuration must be verified/activated before it can be used.
- Production PayWay requires `PAYWAY_PRODUCTION_BASE_URL` to be set and the production configuration to be activated.

---

## Roles, permissions & subscription gating

### User types

| Identity | Scope | Notes |
|---|---|---|
| Business owner | One business workspace | Can manage settings, staff, roles, payment integration, and subscription |
| Staff | One business workspace | Permissions come from the assigned role and are further limited by the subscription plan |
| Super Admin | Platform | Separate login/logout endpoints, refresh cookie, token type, and console |

Business-user tokens are rejected by Super Admin auth, and Super Admin tokens are rejected by business auth.

### Permission catalog

The platform defines **31 permission keys across 10 modules**:

Dashboard, Products, Categories, Inventory, Sales, Reports, Customers, Purchases, Units, Currency.

Permission keys follow a `module.action` format, for example:

```text
sales.view
sales.create
sales.update
sales.cancel
products.view
inventory.adjust
purchases.receive
reports.view
```

Owners can assign permissions from this catalog to business roles. Staff cannot invent new permission keys.

### Subscription gate

| Subscription state | Owner | Staff |
|---|---|---|
| No subscription | Redirected to `/subscription`; only Subscription is shown in the sidebar | Redirected to `/access-denied` with “business subscription is not active” message |
| Active | Workspace available; permissions are limited by the plan's enabled modules | Workspace available; role permissions are limited by the plan's enabled modules |
| Expired | Redirected to `/subscription` only | Access-denied subscription message |
| Inactive | Redirected to `/subscription` only | Access-denied subscription message |

The API enforces this too. While a business has no active subscription, authenticated requests are rejected with **403** except for:

- `GET /api/v1/auth/me` — session bootstrap
- `/api/v1/subscription` — owner-only billing portal endpoints

Even owner-only settings endpoints are blocked until the subscription is active. Subscription changes take effect on the next `/auth/me` refresh or page reload.

Settings routes remain owner-only. Staff access is always bounded by both their role permissions and the active plan's module list.

### Staff seat limits

An active plan can define a `staffLimit`:

- `null` means unlimited staff seats
- A number limits the number of staff accounts assigned to roles
- Adding staff beyond the plan limit is rejected with a clear error
- The subscription page shows current seat usage

---

## Subscription & KHQR billing

### Subscription plans

A subscription plan includes:

- Name and optional description
- Price and currency (`USD` or `KHR`)
- Billing cycle (`monthly` or `yearly`)
- Enabled module keys from the 8 subscription modules:
  - Dashboard
  - Products
  - Categories
  - Inventory
  - Sales / POS
  - Purchases
  - Customers
  - Reports
- Optional staff limit
- Active/inactive status

Only active plans are offered to business owners. Super Admins create and edit plans at `/superadmin/plans`.

### Business subscription states

A business subscription stores:

- The assigned plan
- `status`: `active` or `inactive`
- `startsAt`, optional `endsAt`
- `source`: `superadmin` or `self-service`
- Optional notes and the Super Admin who assigned it

If `endsAt` is in the past, the effective subscription state becomes **expired**, even if the stored status is still `active`.

### Owner billing flow

1. The owner opens `/subscription` from the sidebar, dashboard quick action, or staff-limit notice.
2. The owner selects an available plan.
3. The API creates a pending subscription payment intent with an idempotency key.
4. BizzFlow creates a 15-minute KHQR through the platform PayWay account.
5. The owner scans and pays with ABA Mobile or another KHQR-supported bank app.
6. The billing modal polls the verification endpoint; the owner can also click **Check payment status**.
7. When PayWay confirms approval, BizzFlow:
   - marks the payment succeeded
   - activates or extends the subscription
   - records the subscription period end
   - refreshes the owner's `/auth/me` permissions
8. Only one pending subscription payment is allowed per business. A pending payment can be resumed or cancelled.

### Renewal and plan switching rules

- Paying for the **same currently active plan with an end date** extends `endsAt` by one billing cycle.
- Paying for a **different plan**, an inactive/expired plan, or a plan with no active subscription starts a new period from the current time.
- A same-plan subscription with **no expiry date** cannot be paid for again.
- A zero-priced plan cannot be bought through checkout; contact the platform administrator.
- Repeating verification of an already-approved payment is idempotent and does not extend the plan twice.
- If PayWay reports an approved amount or currency that does not match the stored payment, the payment moves to `requires_review` and the plan is not activated.

### Subscription payment states

`pending` · `succeeded` · `failed` · `expired` · `cancelled` · `requires_review`

Payment records include the plan snapshot, amount, currency, environment, KHQR fields, merchant transaction ID, verification timestamps, and subscription period end.

Subscription payments use `SubscriptionPayment` and are completely separate from POS sale payments (`PaymentTransaction`).

### Platform PayWay integration

Super Admins configure the platform PayWay merchant at `/superadmin/payment-integration`:

1. Choose Sandbox or Production.
2. Save Merchant ID and API Key.
3. Verify the credentials against PayWay.
4. Activate the configuration.

Saving new credentials resets the configuration to **disabled** until it is verified and activated again. Deactivating immediately disables owner subscription checkout for that environment.

The checkout uses the server's `PAYWAY_ENVIRONMENT`. Make sure the matching environment (Sandbox or Production) is configured and active.

---

## Payments and invoicing

BizzFlow has two distinct PayWay integrations:

| Payment purpose | Who pays | Merchant account | Configuration |
|---|---|---|---|
| POS sale payment | Customer | Business's own PayWay merchant | Settings → Payment Integration |
| Subscription payment | Business owner | BizzFlow platform PayWay merchant | Super Admin → Payment Integration |

POS payment flow:

1. Create a draft sale.
2. Add a payment; PayWay payments generate a KHQR using the business's own configuration.
3. Verify payment status; the UI polls the API.
4. Complete the sale, cancel it, or issue a refund depending on the sale state.
5. Generate an invoice PDF for a sale.

Sale totals use exact decimal arithmetic through `decimal.js`. Inventory is updated as sale and purchase workflows progress.

---

## API overview

Base URL (development):

```text
http://localhost:5050/api/v1
```

All business endpoints require:

```http
Authorization: Bearer <access-token>
```

State-changing requests also require:

```http
Cookie: csrfToken=<token>
x-csrf-token: <token>
```

Fetch a CSRF token first with `GET /api/v1/csrf/token`.

### Response envelope

```json
{
  "success": true,
  "message": "Login successful",
  "data": {}
}
```

Errors use the same shape:

```json
{
  "success": false,
  "message": "Validation failed",
  "errors": []
}
```

### Authentication

| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/auth/registration/business/:businessId` | Public | Resolve business invite details and active role options |
| `POST` | `/auth/register/request-otp` | Public + CSRF | Validate registration details and email or resend a 6-digit OTP |
| `POST` | `/auth/register/verify-otp` | Public + CSRF | Verify the OTP and move the registration to `pending_approval` |
| `POST` | `/auth/login` | Public | Log in and receive an access token + refresh cookie |
| `POST` | `/auth/refresh` | Refresh cookie | Rotate the access token |
| `POST` | `/auth/logout` | Public + CSRF | Clear the refresh session |
| `GET` | `/auth/me` | Business auth | Current user, role, business, permissions, subscription |

### Registration approvals

Registration is a three-step flow: enter details → verify email OTP → wait for approval.

- New-business registrations are approved or rejected by a **Super Admin**.
- Staff join registrations require a valid business invite link and an active staff role. They can be approved or rejected by the **business owner** or a Super Admin.
- Approving a new business creates the `Business`, owner `User`, and customer-code counter.
- Approving a staff request creates the staff `User` with the selected active role and enforces the subscription staff limit.
- Approval sends an email and activates the account; rejection sends a notification email.
- OTP codes are 6 digits, expire after 10 minutes, and allow up to 5 attempts.
- Pending or rejected registrations cannot sign in.

| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/registration-requests` | Owner | List staff requests for the owner's business |
| `POST` | `/registration-requests/:registrationId/approve` | Owner | Approve a staff request with an active `roleId` |
| `POST` | `/registration-requests/:registrationId/reject` | Owner | Reject a staff request with an optional reason |

### Subscription billing (owner only)

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/subscription` | Current subscription, plans, payment availability, pending payment, history |
| `POST` | `/subscription/checkout` | Start a KHQR subscription payment for a plan |
| `POST` | `/subscription/payments/:paymentId/verify` | Verify a payment and activate/extend the plan on approval |
| `POST` | `/subscription/payments/:paymentId/cancel` | Cancel a pending payment and close its QR |

### Super Admin

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/superadmin/auth/login` | Super Admin login |
| `POST` | `/superadmin/auth/refresh` | Refresh Super Admin access token |
| `POST` | `/superadmin/auth/logout` | Super Admin logout |
| `GET` | `/superadmin/auth/me` | Current Super Admin |
| `GET` | `/superadmin/overview` | Platform metrics |
| `GET` | `/superadmin/module-catalog` | Available subscription modules |
| `GET` | `/superadmin/registration-requests` | List pending/history registration requests |
| `POST` | `/superadmin/registration-requests/:registrationId/approve` | Approve a new business or staff request |
| `POST` | `/superadmin/registration-requests/:registrationId/reject` | Reject a registration request |
| `GET` / `POST` | `/superadmin/plans` | List / create plans |
| `PATCH` | `/superadmin/plans/:id` | Update or toggle a plan |
| `GET` | `/superadmin/businesses` | List business metadata |
| `GET` | `/superadmin/businesses/:businessId` | Business metadata + subscription |
| `PUT` | `/superadmin/businesses/:businessId/subscription` | Assign or update a subscription |
| `GET` / `PUT` | `/superadmin/payment-config` | Read / save platform PayWay credentials |
| `POST` | `/superadmin/payment-config/activate` | Verify credentials and activate |
| `POST` | `/superadmin/payment-config/deactivate` | Disable subscription payments |

Super Admin routes use separate tokens from business routes.

### Business workspace endpoints

Route groups mounted under `/api/v1`:

| Group | Base path | What it covers |
|---|---|---|
| Dashboard | `/dashboard` | `GET /overview` |
| Products | `/products` | Product list/details, create/update, image, variants, SKU management |
| Categories | `/categories` | List, create, update, deactivate |
| Inventory | `/inventory` | Stock list, adjustments, movement history |
| Sales | `/sales` | Draft sales, completion, payments, PayWay, refunds, cancellation, invoice PDF |
| Purchases | `/purchases` | Purchase lifecycle, completion/receive, supplier payments, cancellation |
| Customers | `/customers` | List, details, create, update, deactivate/reactivate |
| Reports | `/reports` | Sales, purchase, profit, and inventory reports |
| Roles | `/roles` | Business role list/create/update/delete |
| Permissions | `/permissions` | Permission catalogue |
| Staff | `/staff` | Staff list, invite/create, update, activate/deactivate |
| Registration requests | `/registration-requests` | Owner approval queue for staff join requests |
| Units | `/units` | Units of measure |
| Currency | `/currency` | Currency settings, current rate, rate history |
| Business | `/businesses/me` | Profile, logo, business PayWay integration |
| Users | `/users/me` | Profile, avatar, password |
| Health | `/health` | Service health |

The detailed request and response schemas live in `backend/src/validations/` and `backend/src/routes/v1/`.

### Rate limits

| Endpoint category | Limit |
|---|---|
| Business login | 5 attempts / 15 minutes |
| Business registration OTP requests | 5 requests / 15 minutes |
| Business registration OTP verification | 10 attempts / 15 minutes |
| Business token refresh | 10 requests / 15 minutes |
| Super Admin login | 5 attempts / 15 minutes |
| Super Admin refresh | 20 requests / 15 minutes |
| CSRF token fetch | 30 requests / 15 minutes |

---

## Data model

| Domain | Models |
|---|---|
| Tenancy & access | `Business`, `User`, `BusinessRole`, `RegistrationRequest`, `RefreshToken`, `SuperAdmin`, `SuperAdminRefreshToken` |
| Catalogue & stock | `Category`, `Unit`, `Product`, `ProductVariant`, `SkuRegistry`, `InventoryBalance`, `StockMovement` |
| Sales & payments | `Sale`, `PaymentTransaction`, `InvoiceCounter` |
| Purchases | `Purchase`, `PurchaseCounter` |
| Customers | `Customer`, `CustomerCodeCounter` |
| Currency | `CurrencySettings`, `ExchangeRate` |
| Subscriptions | `SubscriptionPlan`, `BusinessSubscription`, `SubscriptionPayment`, `PlatformPaymentConfig` |
| Business PayWay | `BusinessPaymentConfig` |

All operational records are scoped by `businessId`. Passwords are hashed, payway keys are encrypted at rest, and selected secret fields are excluded from normal Mongoose queries.

---

## Frontend overview

### Main routes

| Route | Purpose |
|---|---|
| `/` | Dashboard |
| `/auth/register` | 3-step registration: details → email OTP → pending approval |
| `/products`, `/products/:id` | Products and product details |
| `/categories` | Product categories |
| `/inventory` | Stock overview and adjustments |
| `/sales`, `/sales/new`, `/sales/:id` | POS sales |
| `/purchases`, `/purchases/new`, `/purchases/:id` | Purchases |
| `/customers` | Customers |
| `/reports` | Reports |
| `/settings/*` | Owner-only settings (business, payment integration, staff, roles, permissions, units, currency, users) |
| `/settings/access-requests` | Owner staff invite link + staff registration approval queue |
| `/subscription` | Owner-only subscription portal |
| `/superadmin/*` | Super Admin console (own layout and authentication) |
| `/superadmin/registration-requests` | Super Admin approval queue for new businesses and staff requests |
| `/access-denied` | Shown to staff whose role or business subscription has no usable access |

### Frontend structure

- `app/pages/` — Nuxt file-based routes
- `app/views/` — Page-level feature views
- `app/components/` — Reusable UI and feature components
- `app/services/` and `app/repositories/` — API access layers
- `app/stores/` — Auth state (business + Super Admin)
- `app/middleware/` — `auth`, `guest`, `superadmin-auth`, `superadmin-guest`
- `app/composables/` — Shared logic such as permission checks
- `app/types/` — TypeScript contracts

There are two separate authenticated shells:

- Default business layout with the workspace sidebar
- Super Admin layout with its own sidebar and navigation

---

## Scripts reference

### Backend (`backend/`)

| Command | Purpose |
|---|---|
| `npm run dev` | Start API with tsx watch |
| `npm run dev:pm2` | Start under PM2 development mode |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Run compiled production server |
| `npm run type-check` | TypeScript type check |
| `npm test` | Run Vitest tests |
| `npm run seed:superadmin -- ...` | Create or update a Super Admin |
| `npm run migrate:product-skus` | Product SKU migration |
| `npm run migrate:variant-combination-keys` | Variant combination key migration |
| `npm run migrate:inventory-indexes` | Inventory index migration |
| `npm run migrate:customer-code-counters` | Customer code counter migration |
| `npm run migrate:customer-indexes` | Customer index migration |

### Frontend (`frontend/`)

| Command | Purpose |
|---|---|
| `npm run dev` | Start Nuxt dev server on port 3003 |
| `npm run build` | Build production bundle |
| `npm run preview` | Preview the production build |
| `npm run type-check` | Nuxt type check |
| `npm test` | Run Vitest tests |
| `npm run test:watch` | Run frontend tests in watch mode |

---

## Testing

```bash
# Backend
cd backend
npm run type-check
npm test
npm run build

# Frontend
cd frontend
npm run type-check
npm test
npm run build
```

The test suites use a separate MongoDB database selected by `MONGODB_TEST_DATABASE` (default `bizzflow_test`). Never point the test database settings at live business data.

Current coverage:

- Backend: 40 test files / 295 tests
- Frontend: 11 test files / 69 tests

Integration tests cover authentication, tenant isolation, sales, purchases, inventory, reports, staff permissions, subscriptions, Super Admin access, and subscription access gates. PayWay provider calls are mocked in tests; no real charges are made.

---

## Production build

### Backend

```bash
cd backend
npm run build
NODE_ENV=production npm start
```

### Frontend

```bash
cd frontend
NUXT_PUBLIC_API_BASE=https://api.example.com/api/v1 npm run build
npm run preview
```

### Production checklist

- [ ] Use a MongoDB replica set with backups
- [ ] Set `NODE_ENV=production`
- [ ] Use strong, unique `JWT_ACCESS_SECRET` and `CSRF_SECRET`
- [ ] Set a 32-byte hex `PAYMENT_CREDENTIAL_ENCRYPTION_KEY` and keep it stable
- [ ] Set production `CORS_ORIGIN` and `FRONTEND_URL`
- [ ] Configure Cloudinary production credentials
- [ ] Enable HTTPS and set the production `NUXT_PUBLIC_API_BASE`
- [ ] Set `PAYWAY_ENABLED=true`, `PAYWAY_ENVIRONMENT=production`, and `PAYWAY_PRODUCTION_BASE_URL`
- [ ] Configure and activate platform PayWay under Super Admin → Payment Integration
- [ ] Seed a real Super Admin with a strong password
- [ ] Create active subscription plans before onboarding business users
- [ ] Run `npm run type-check`, `npm test`, and `npm run build` in both apps

---

## Security notes

- Never commit `.env` files, API keys, RSA keys, or the credential encryption key.
- The refresh-token and CSRF cookies are HTTP-only/same-site aware; use HTTPS in production.
- Every state-changing business API request must send a valid CSRF token.
- Business PayWay credentials are encrypted at rest and API keys are excluded from responses.
- The platform subscription PayWay configuration is separate from all business payment configurations.
- Super Admin endpoints expose only business metadata; they do not expose POS operational data.
- Per-business authorization is enforced in services and API queries using the authenticated `businessId`.
- Subscription access is checked on the server for every authenticated business request, not just hidden in the UI.
- OTPs are hashed at rest, expire after 10 minutes, and are limited to 5 verification attempts.
- New accounts exist only after approval; pending and rejected registrations cannot log in.
- Login, registration OTP, refresh, and CSRF endpoints are rate-limited.

---

## Troubleshooting

### “Invalid environment configuration” on backend startup

One or more required variables is missing or invalid. Check `backend/.env` against `backend/.env.example`. Required secrets need to meet their minimum lengths, and `PAYMENT_CREDENTIAL_ENCRYPTION_KEY` must be exactly 64 hex characters if set.

### MongoDB transaction error

BizzFlow requires a replica set. With Docker Compose, run `docker compose up -d` and confirm the `mongo-init` container has initiated replica set `rs0`. If you use a local MongoDB service, start it as a replica set and include `replicaSet=rs0` in `MONGODB_URI`.

### 403 “An active subscription is required...”

The business has no active subscription. The owner should open `/subscription`; a Super Admin can assign a plan from `/superadmin/businesses`. Staff should contact the business owner.

### Subscription checkout is disabled or unavailable

Check:

1. The platform PayWay configuration is saved and **active** for the server's `PAYWAY_ENVIRONMENT`.
2. `PAYWAY_ENABLED=true`.
3. At least one active subscription plan exists.
4. The plan's price is greater than zero for online checkout.
5. The saved credentials pass the “Verify & activate” step.

### CSRF error on API requests

Fetch `GET /api/v1/csrf/token`, retain the `csrfToken` cookie, and send the same token in `x-csrf-token` on state-changing requests. The frontend API client handles this automatically.

### Frontend API requests fail or return 404

Verify `frontend/.env`:

```env
NUXT_PUBLIC_API_BASE=http://localhost:5050/api/v1
```

Then restart the Nuxt dev server after changing the variable.

### Too many login attempts

Login endpoints are rate-limited. Wait for the 15-minute window or restart the local development API to reset the in-memory limiter. Do not bypass these limits in production.

---

<div align="center">
  <p><strong>BizzFlow</strong> — run your business. understand your business.</p>
</div>
