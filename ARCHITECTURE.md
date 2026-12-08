# System Architecture — Auto Repair Hub

How **Auto Repair Hub** is built: the browser UI, the Express API, the security layers and the MariaDB/MySQL database. For setup and usage see [README.md](README.md).

## Contents

1. [High-level overview](#1-high-level-overview)
2. [Project structure](#2-project-structure)
3. [Backend layers](#3-backend-layers)
4. [Request lifecycle](#4-request-lifecycle)
5. [Authentication and session lifecycle](#5-authentication-and-session-lifecycle)
6. [Roles and access control](#6-roles-and-access-control)
7. [Database schema](#7-database-schema)
8. [Service jobs and inventory](#8-service-jobs-and-inventory)
9. [Frontend architecture](#9-frontend-architecture)
10. [Theming and motion](#10-theming-and-motion)
11. [Security controls](#11-security-controls)
12. [Testing strategy](#12-testing-strategy)
13. [Design decisions and trade-offs](#13-design-decisions-and-trade-offs)

---

## 1. High-level overview

```mermaid
flowchart LR
    Browser["Browser<br/>Vanilla HTML/JS + Tailwind + Chart.js"]
    Express["Express 4<br/>src/server.js"]
    Security["Helmet CSP · CORS · CSRF · Rate limiters"]
    AuthMW["Auth and RBAC<br/>verifyToken · requirePasswordChanged · requireRole"]
    Validators["express-validator"]
    Controllers["Controllers<br/>src/controllers"]
    Pool["mysql2/promise pool"]
    DB[("MariaDB / MySQL")]

    Browser -->|"HttpOnly cookies + X-CSRF-Token"| Express
    Express --> Security --> AuthMW --> Validators --> Controllers --> Pool --> DB
```

The app is a classic server-rendered-static + JSON API design: Express serves the static HTML/CSS/JS from `public/` and a REST API under `/api`. There is no frontend framework and no build step for JavaScript; Tailwind is compiled to a single CSS file.

---

## 2. Project structure

```text
Auto_Repair_Hub/
├── database/
│   ├── schema.sql                  # Tables and indexes only (no sample data)
│   ├── migrate.js                  # Repeatable migration runner
│   └── migrations/                 # 001-auth.sql, ...
├── public/
│   ├── css/
│   │   ├── style.css               # Design tokens (light + dark) and base styles
│   │   ├── ui.css                  # Components, layout, motion, effects
│   │   ├── tailwind-input.css      # Tailwind source
│   │   ├── tailwind.css            # Compiled output (npm run build)
│   │   ├── extracted.css           # w-pct-* bar widths and small utilities
│   │   └── password-change.css
│   ├── fonts/                      # Self-hosted Inter + Material Symbols subset
│   ├── images/                     # logo.webp
│   ├── js/
│   │   ├── theme.js                # Applies theme/sidebar state before first paint
│   │   ├── api.js                  # fetch wrapper, auth guard, theme API
│   │   ├── layout.js               # Sidebar, header, drawer, bottom nav
│   │   ├── common.js               # escapeHTML, list states, KPI count-up
│   │   ├── modal.js · toast.js · idle.js · fx.js
│   │   └── <page>.js               # One script per page
│   ├── vendor/                     # Self-hosted Chart.js
│   └── *.html                      # login, change-password, index, analytics, customer,
│                                   # cars, services, parts, employee, users, 404
├── scripts/
│   └── verify-local-database.js    # Real-DB integration checks (npm run test:db)
├── src/
│   ├── config/                     # database, env, defaults, bootstrapAdmin
│   ├── controllers/                # auth, customer, employee, car, service, part, dashboard
│   ├── middleware/                 # auth, csrf, loginLockout, validation, error
│   ├── routes/                     # one router per resource
│   └── server.js                   # App entry point
├── tests/                          # Jest + Supertest (mocked database)
├── ARCHITECTURE.md
├── README.md
├── .env.example
└── package.json
```

---

## 3. Backend layers

| Layer | Location | Responsibility |
| --- | --- | --- |
| **Entry and bootstrap** | `src/server.js`, `src/config/{env,defaults,bootstrapAdmin}.js` | Validate required env vars, create the first `admin` when `User` is empty, warn about accounts still on a temporary password, configure Helmet CSP, CORS, CSRF and rate limiters, mount routes. |
| **Routes** | `src/routes/*.js` | Map endpoints to auth/RBAC middleware, validation chains and controller handlers (`auth`, `customers`, `employees`, `cars`, `services`, `parts`, `dashboard`). |
| **Middleware** | `src/middleware/*.js` | `authMiddleware` (`verifyToken`, `requirePasswordChanged`, `requireRole`, `requireAdmin`), `csrfMiddleware`, `loginLockout`, `validationMiddleware`, `errorMiddleware`. |
| **Controllers** | `src/controllers/*.js` | Parameterised SQL (`?` placeholders), row-locked transactions (`FOR UPDATE`), PDF invoice streaming (PDFKit), `[AUDIT]` logs for sensitive admin actions. |
| **Database** | `src/config/database.js`, `database/*` | `mysql2/promise` pool, normalised InnoDB schema with foreign keys and indexes, repeatable SQL migrations. |

---

## 4. Request lifecycle

Every API call passes the same chain, in order. A request stops at the first layer that rejects it.

```mermaid
flowchart TD
    A[Incoming /api request] --> B[Helmet and CORS]
    B --> C[Rate limiter]
    C --> D{Mutating method?}
    D -- yes --> E[CSRF check<br/>cookie = header]
    D -- no --> F
    E --> F[verifyToken<br/>JWT signature + live user from DB]
    F --> G{must_change_password?}
    G -- yes, route not allowed --> X1[403 PASSWORD_CHANGE_REQUIRED]
    G -- no --> H[requireRole]
    H --> I[express-validator]
    I --> J[Controller + parameterised SQL]
    J --> K[JSON response]
    J -. error .-> L[errorMiddleware<br/>generic 5xx]
```

---

## 5. Authentication and session lifecycle

1. **First-run bootstrap.** Before `app.listen()`, `ensureInitialAdmin(db)` runs `SELECT COUNT(*) FROM User`. If it is `0`, it hashes `DEFAULT_ADMIN_PASSWORD` (`src/config/defaults.js`) with `bcryptjs` (`BCRYPT_ROUNDS = 12`) and inserts `admin` with `must_change_password = TRUE`. A duplicate-key error is ignored so concurrent starts are safe.
2. **Cookie-only dual tokens.**
   - `access_token` (15 min) and `refresh_token` (7 days) are `HttpOnly`, `SameSite=Strict` cookies. `COOKIE_SECURE` can be turned off for local HTTP.
   - Each refresh token carries a `jti` stored in `RefreshToken`. Rotation runs in a transaction that locks the `User` and `RefreshToken` rows (`FOR UPDATE`). Reusing a revoked `jti` revokes every active refresh token for that user.
3. **Database-backed authorisation.**
   - `verifyToken` checks the JWT signature, then loads the live user with `loadUserById(decoded.id)`. Token claims are never trusted for `role`, `employee_id` or `must_change_password`, so a role change or password reset applies on the very next request.
   - `requirePasswordChanged` returns `403 { code: 'PASSWORD_CHANGE_REQUIRED' }` while `must_change_password` is true, except for `/api/auth/me`, `/api/auth/change-password`, `/api/auth/logout` and `/api/auth/refresh`.
4. **Changing the password.** `POST /api/auth/change-password` checks the current password, enforces complexity (8+ characters, at most 72 bytes, upper, lower, digit, special), rejects the current password and the default, clears the flag, revokes older refresh tokens and issues fresh cookies.
5. **Admin reset.** An admin can reset another user to the temporary default. That sets the flag again, deletes the user's refresh tokens and writes an `[AUDIT]` line. Self-reset is rejected.
6. **Idle timeout.** `idle.js` warns after 28 minutes of inactivity and signs the user out at 30.

```mermaid
sequenceDiagram
    participant U as Browser
    participant API as Express API
    participant DB as MariaDB

    U->>API: POST /api/auth/login (admin / temporary password)
    API->>DB: Verify bcrypt hash, load must_change_password
    API-->>U: 200 + cookies + mustChangePassword: true
    U->>API: GET /api/customers
    API->>DB: loadUserById() → must_change_password = TRUE
    API-->>U: 403 PASSWORD_CHANGE_REQUIRED
    U->>U: Redirect to change-password.html
    U->>API: POST /api/auth/change-password
    API->>DB: Update hash, flag = FALSE, revoke old tokens
    API-->>U: 200 + fresh cookies + mustChangePassword: false
```

---

## 6. Roles and access control

| Capability | admin | staff | mechanic |
| --- | :---: | :---: | :---: |
| Dashboard and Analytics | ✅ | ✅ | — |
| Customers and Vehicles | ✅ | ✅ | — |
| Service jobs (all) | ✅ | ✅ | — |
| Service jobs (assigned to them) | ✅ | ✅ | ✅ |
| Financial totals and customer phone on jobs | ✅ | ✅ | hidden |
| Parts inventory | ✅ | ✅ | — |
| Technician roster | ✅ | ✅ (no salaries) | — |
| Employees (with salaries) | ✅ | — | — |
| User accounts and password reset | ✅ | — | — |
| Reopen a completed job | ✅ | — | — |

Enforcement happens **server-side** with `requireRole`, and in SQL for mechanics (queries are scoped to the linked `employee_id`). The client also hides links and buttons, but that is a convenience, not a security control.

---

## 7. Database schema

```mermaid
erDiagram
    Customer ||--o{ Car : owns
    Car ||--o{ ServiceJob : undergoes
    Employee ||--o{ ServiceJob : assigned_to
    Employee ||--o| User : linked_to
    ServiceJob ||--o{ ServiceJobPart : uses
    Part ||--o{ ServiceJobPart : included_in
    User ||--o{ RefreshToken : owns
```

| Table | Key columns |
| --- | --- |
| `User` | `user_id`, `username` (unique), `password_hash`, `role` (`admin` · `staff` · `mechanic`), `must_change_password`, `employee_id` (nullable, unique FK) |
| `RefreshToken` | `jti` (PK), `user_id` (FK), `expires_at`, `revoked_at` |
| `Customer` | `customer_id`, `name`, `phone`, `email`, `is_deleted` |
| `Employee` | `employee_id`, `name`, `role`, `phone`, `salary`, `is_deleted` |
| `Car` | `car_id`, `vin` (unique), `manufacturer`, `model`, `year`, `color`, `customer_id` (FK), `is_deleted` |
| `ServiceJob` | `job_id`, `car_id` (FK), `employee_id` (FK, nullable), `job_date`, `description`, `total_cost`, `status` (`Pending` · `In Progress` · `Completed` · `Cancelled`) |
| `Part` | `part_id`, `part_name`, `part_number` (unique), `unit_price`, `stock_quantity`, `min_stock_alert`, `is_deleted` |
| `ServiceJobPart` | `job_part_id`, `job_id` (FK), `part_id` (FK), `quantity_used`, `unit_price` (price at the time of use) |

Notes:
- Money columns are `DECIMAL(10,2)`.
- `Customer`, `Employee`, `Car` and `Part` use soft deletes (`is_deleted`), so history is preserved and every list query filters on it.
- `ServiceJobPart.unit_price` is a snapshot, so changing a part's price later does not rewrite old invoices.
- Migrations in `database/migrations/` are repeatable and keep existing data.

---

## 8. Service jobs and inventory

### Job status

```mermaid
stateDiagram-v2
    [*] --> Pending
    Pending --> InProgress: start work
    InProgress --> Completed: finish
    Pending --> Cancelled
    InProgress --> Cancelled
    Completed --> InProgress: admin reopen (audited)

    InProgress: In Progress
```

A completed job is **locked**: adding or removing parts returns `409`. Only an admin can reopen it, and the reopen writes an `[AUDIT]` log line.

### Adding a part to a job

The stock change and the cost change happen together or not at all.

```mermaid
sequenceDiagram
    participant C as Client
    participant S as serviceController
    participant DB as MariaDB

    C->>S: POST /api/services/:id/parts
    S->>DB: BEGIN
    S->>DB: SELECT job ... FOR UPDATE
    S->>DB: SELECT part ... FOR UPDATE
    alt job is Completed
        S->>DB: ROLLBACK
        S-->>C: 409 job locked
    else not enough stock
        S->>DB: ROLLBACK
        S-->>C: 400 insufficient stock
    else ok
        S->>DB: UPDATE Part SET stock_quantity = stock_quantity − qty
        S->>DB: INSERT ServiceJobPart (price snapshot)
        S->>DB: UPDATE ServiceJob SET total_cost = total_cost + qty × price
        S->>DB: COMMIT
        S-->>C: 200
    end
```

Removing a part, or deleting an open job, runs the reverse: stock is restored and the total is reduced. Row locks make two people adding the last unit at the same time safe: exactly one succeeds.

---

## 9. Frontend architecture

- **Strict CSP, no inline code.** `helmet` enforces `script-src 'self'`, `script-src-attr 'none'`, `style-src 'self'` and `style-src-attr 'none'`. All code lives in `public/js/` and `public/css/`. Pages use `addEventListener` and `data-click` / `data-submit` / `data-input` attribute delegation instead of `onclick`.
- **One script per page** (`index.js`, `services.js`, …) on top of shared modules:

| Module | Role |
| --- | --- |
| `theme.js` | Runs in `<head>` before first paint; sets `data-theme` and `data-sidebar` from `localStorage` (or the OS preference) so there is no flash |
| `api.js` | `fetch` wrapper: injects `X-CSRF-Token`, deduplicates `401` refreshes, redirects on `403 PASSWORD_CHANGE_REQUIRED`, `requireAuth()` guard, client-side role hiding, theme API |
| `layout.js` | Role-filtered sidebar, sticky header with search, user chip and theme toggle, mobile drawer, bottom nav, auto-hiding sidebar |
| `common.js` | `escapeHTML`, `trapDialogFocus`, `listState` (loading / empty / error), `[data-countup]` KPI observer |
| `modal.js`, `toast.js` | Accessible dialogs with focus trap; polite live-region toasts |
| `idle.js` | 30-minute inactivity tracker with a countdown modal |
| `fx.js` | Optional visual effects (see below) |

- **Safe rendering.** Every dynamic value inserted into the DOM goes through `escapeHTML`.
- **Icons.** Material Symbols is a self-hosted *subset*. A glyph that is not in the subset renders as plain text, so new icons must be added to `fonts/symbols-subset.txt` first.
- **Responsive layout.** Sidebar on desktop and tablet, drawer plus bottom bar below 768 px.

---

## 10. Theming and motion

**Tokens.** `style.css` defines every colour as a CSS variable, plus a parallel `--rgb-*` triplet so alpha values can be written as `rgb(var(--rgb-secondary) / 0.3)`. The light theme lives in `:root`; the dark theme is a token override at `:root[data-theme="dark"]`. Components never hard-code colours, so adding a theme means overriding tokens, not editing components.

| Theme | Surface | Accent |
| --- | --- | --- |
| Light "warm paper" | `#f6f1e9` / `#ffffff` | amber `#a85600` |
| Dark "warm graphite" | `#161513` / `#201f1c` | amber `#f0a23b` |

**Glass surfaces.** `--glass-fill`, `--glass-border`, `--glass-blur` and elevation tokens give cards, header and sidebar a consistent frosted look, with solid fallbacks when `backdrop-filter` or transparency is unavailable.

**Motion.** Effects are progressive enhancement and degrade to a normal static UI:

| Effect | Where |
| --- | --- |
| Page entrance, row fade-in, bar grow, KPI count-up, shimmer placeholders | `ui.css`, `common.js` |
| Card hover lift and cursor-following border glow | `ui.css`, `fx.js` |
| Button ripple | `fx.js` |
| Jelly sliding pill on filter groups | `fx.js` |
| Smooth cursor (mouse devices only) | `fx.js` |
| Sun/moon theme toggle, theme cross-fade, night stars in dark mode | `ui.css`, `api.js` |

Everything is disabled under `prefers-reduced-motion`; cursor and glow are also disabled on touch devices.

---

## 11. Security controls

| Control | Detail |
| --- | --- |
| **CSRF** | Double-submit token (`csrf_token` cookie + `X-CSRF-Token` header) on mutating requests |
| **Brute-force and abuse** | `loginLockout.js` (per username + IP exponential lockout, plus a per-username global cap, kept in memory) and `express-rate-limit` on `/api`, `/api/auth/login`, `/refresh`, `/register`, `/change-password` and `/users` |
| **SQL safety** | Parameterised `?` bindings everywhere, whitelisted sort columns and limits, `escapeLike` for search patterns |
| **Output safety** | `escapeHTML` on dynamic DOM, generic 5xx messages from `errorMiddleware` so internals never leak |
| **Passwords** | `bcryptjs` cost 12, complexity rules, forced change of the temporary password |
| **Sessions** | Short-lived access token, rotating refresh token with reuse detection, per-request user reload |
| **Transport and headers** | Helmet with a self-only CSP, CORS allow-list, `SameSite=Strict` cookies, optional `Secure` flag |
| **Audit logging** | `[AUDIT]` console warnings when completed jobs are reopened, passwords are reset or accounts are deleted |

---

## 12. Testing strategy

| Suite | Command | What it proves |
| --- | --- | --- |
| **Unit and security** | `npm test` | Jest + Supertest with a mocked database (`mockDbBySql` helper): auth flows, RBAC matrix, validation, CSRF, lockout, frontend security checks (no inline code, scripts resolve) |
| **Real database** | `npm run test:db` | Creates and drops a disposable `auto_repair_hub_test_*` database: repeatable migrations, empty-DB admin bootstrap, forced password change, staff creation and reset, concurrent refresh rotation and replay revocation, mechanic SQL scoping, transactional stock updates, completed-job locking, dashboard aggregates |

The mocked suite is fast and runs on every change. The real-database script covers what mocks cannot: locking behaviour, concurrency and actual SQL.

---

## 13. Design decisions and trade-offs

| Decision | Why | Trade-off |
| --- | --- | --- |
| **Vanilla JS, no framework** | Easy to read and debug for a course project; no JS build pipeline | More manual DOM code; shared UI is by convention |
| **Cookie sessions, not `localStorage` tokens** | `HttpOnly` cookies are not readable by scripts, which limits XSS damage | Needs CSRF protection |
| **Load the user from the DB on every request** | Role changes, password resets and deactivation apply immediately | One extra indexed query per request |
| **Soft deletes** | Keeps job and invoice history intact | Every query must filter `is_deleted` |
| **Price snapshot on `ServiceJobPart`** | Old invoices never change when prices change | Slight duplication of price data |
| **Row locks inside transactions** | Stock and totals can't drift under concurrent edits | Short lock waits under heavy contention |
| **In-memory login lockout** | No extra infrastructure | Resets when the server restarts; not shared across multiple instances |
| **Fixed temporary admin password** | Zero-setup first run | Public default; protected only by the forced change. Use a random one-time password or a setup page for any real deployment |