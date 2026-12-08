<div align="center">

# 🔧 Auto Repair Hub

**Run an auto repair shop from one clean dashboard.**
Customers, vehicles, service jobs, parts inventory, analytics, user accounts and PDF invoices.

![Node.js](https://img.shields.io/badge/Node.js-18%2B-339933?logo=node.js&logoColor=white)
![Express](https://img.shields.io/badge/Express-4-000000?logo=express&logoColor=white)
![MariaDB](https://img.shields.io/badge/MariaDB%20%2F%20MySQL-003545?logo=mariadb&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind-3.4-06B6D4?logo=tailwindcss&logoColor=white)
![Tests](https://img.shields.io/badge/tests-Jest%20%2B%20Supertest-C21325?logo=jest&logoColor=white)
![License](https://img.shields.io/badge/license-ISC-blue)

[Quick start](#quick-start) · [First login](#first-login) · [Architecture](ARCHITECTURE.md) · [Troubleshooting](#troubleshooting)

</div>

Built as a DBMS course and hobby project with an **Express + MariaDB/MySQL** backend and a **vanilla JS + Tailwind** frontend: no framework, no inline scripts, strict CSP.

> 📐 System diagrams, module responsibilities, project structure, auth/CSRF flows and the database design live in [ARCHITECTURE.md](ARCHITECTURE.md).

---

## Contents

- [Highlights](#highlights)
- [Quick start](#quick-start)
- [First login](#first-login)
- [Roles and permissions](#roles-and-permissions)
- [Scripts](#scripts)
- [Configuration](#configuration)
- [API overview](#api-overview)
- [Design system and UI](#design-system-and-ui)
- [Security](#security)
- [Testing](#testing)
- [Troubleshooting](#troubleshooting)
- [Known limitations](#known-limitations)
- [License](#license)

---

## Highlights

| Area | What you get |
| --- | --- |
| **Shop operations** | Customers, vehicle fleet, service jobs with status tracking (Pending, In Progress, Completed, Cancelled), employee directory |
| **Inventory** | Parts catalogue with low-stock alerts. Adding a part to a job decrements stock and updates the job total in one transaction; removing it restores both |
| **Invoicing** | PDF invoices streamed per service job (PDFKit). Completed jobs are locked against part changes (`409`) |
| **Analytics** | Revenue by timeframe (Today / Week / Month / Year / All time), parts vs labor split, trend charts (self-hosted Chart.js) |
| **Accounts** | First-run admin bootstrap, forced password change, admin user management with password reset |
| **UI** | Light and dark themes, glass surfaces, responsive layout with an auto-hiding sidebar, motion effects that respect `prefers-reduced-motion` |

---

## Quick start

**Prerequisites:** Node.js 18+ and a running MariaDB or MySQL server.

```bash
# 1. Install dependencies
npm ci

# 2. Configure environment
cp .env.example .env        # then edit .env (see Configuration)

# 3. Create the schema and apply migrations
mysql -u <user> -p < database/schema.sql
npm run migrate

# 4. Build the CSS and start the server
npm run build
npm start
```

Open <http://localhost:3000/login.html>.

For local development over plain HTTP, set `COOKIE_SECURE=false` in `.env`.

### Upgrading an existing database

Run `npm run migrate` against your configured database before starting the upgraded server. Migrations are repeatable and preserve existing data.

---

## First login

There is no seed data. On the first start with an empty `User` table the server creates an administrator:

| Username | Temporary password |
| --- | --- |
| `admin` | `ChangeMe@123` (defined in `src/config/defaults.js`) |

You are redirected to `change-password.html` and cannot use any other page or API until you choose a new password. The new password must differ from both your current one and the default.

> **Warning:** the default password is public in this repository. The forced change is the only protection, so sign in and change it immediately. If you ever deploy this beyond your own machine, replace the bootstrap with a random one-time password or a setup page.

The server logs a warning on every start while any account is still waiting to change its password.

---

## Roles and permissions

| Role | Access |
| --- | --- |
| **admin** | Everything, including Employees (`employee.html`) and Users (`users.html`) |
| **staff** | Customers, Vehicles, Service Jobs, Parts, Analytics, technician roster (without salaries) |
| **mechanic** | Only service jobs assigned to their linked employee; financial totals and customer phone numbers are hidden |

Admins manage accounts on the **Users** page: create accounts (they receive the temporary default password), edit username, role and employee link, reset a password to the default, and delete accounts. A reset forces a new password change and revokes that user's refresh tokens.

Mechanic accounts should be linked to an employee record, otherwise they will see no jobs.

---

## Scripts

| Command | Purpose |
| --- | --- |
| `npm start` | Start the server (`src/server.js`) |
| `npm run dev` | Start in development mode |
| `npm run build` | Compile Tailwind to `public/css/tailwind.css` |
| `npm run migrate` | Apply database migrations (repeatable) |
| `npm test` | Unit and security suites (mocked database) |
| `npm run test:db` | Real-database integration checks on a disposable test database |

---

## Configuration

Copy `.env.example` to `.env` and set:

| Variable | Notes |
| --- | --- |
| `JWT_SECRET`, `JWT_REFRESH_SECRET` | Long random strings, different from each other |
| `DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | Database connection |
| `ALLOWED_ORIGINS` | Allowed browser origins for CORS |
| `COOKIE_SECURE` | `true` behind HTTPS, `false` for local HTTP |
| `TRUST_PROXY` | Set when running behind a reverse proxy |
| `PORT` | Defaults to `3000` |

Never commit `.env`.

---

## API overview

All routes live under `/api` and require authentication except login, refresh and the CSRF cookie. Business routes return `403 PASSWORD_CHANGE_REQUIRED` while the account still has a temporary password.

| Resource | Base path |
| --- | --- |
| Auth and users | `/api/auth` (login, refresh, logout, me, change-password, register, users, users/:id/reset-password) |
| Customers | `/api/customers` |
| Vehicles | `/api/cars` |
| Service jobs | `/api/services` (also `/:id/parts`, `/technicians`, invoice PDF) |
| Parts | `/api/parts` |
| Employees | `/api/employees` (admin) |
| Dashboard | `/api/dashboard/stats` |

State-changing requests need the `X-CSRF-Token` header matching the `csrf_token` cookie.

---

## Design system and UI

- **Themes:** light "warm paper" (cream surfaces, amber accent `#a85600`) and dark "warm graphite" (`#161513` surfaces, amber `#f0a23b`). The choice is saved in `localStorage` and falls back to the OS setting. Colours are CSS variables in `public/css/style.css`; the dark theme is a token override.
- **Typography and icons:** self-hosted Inter and a Material Symbols subset (add new icons to the subset before using them).
- **Layout:** auto-hiding sidebar on desktop (opens on hover, can be pinned), drawer and bottom bar on mobile.
- **Motion** (`public/js/fx.js`, `public/css/ui.css`): KPI count-up, page entrance, card hover lift and edge glow, button ripples, jelly filter pills, smooth cursor, sun/moon theme toggle with night stars. Everything is off with `prefers-reduced-motion`; cursor and glow are off on touch devices.

---

## Security

- Short-lived access token (15 min) and rotating refresh token (7 days) in `HttpOnly`, `SameSite=Strict` cookies; refresh reuse revokes the session
- Double-submit CSRF protection
- Login lockout per username and IP, plus rate limiting
- `helmet` with a self-only Content Security Policy (no inline scripts or styles)
- `express-validator` on inputs, parameterised SQL, escaped `LIKE` patterns
- `bcryptjs` password hashing (cost 12)
- Soft deletes, completed-job locks, admin-only job reopen with an `[AUDIT]` log line
- 30-minute idle timeout with a warning modal

---

## Testing

```bash
npm test          # fast, mocked database
npm run test:db   # needs a local MariaDB/MySQL; creates and drops auto_repair_hub_test_*
```

`test:db` covers repeatable migrations, empty-database admin bootstrap, forced password change, staff creation and reset, concurrent refresh rotation and replay revocation, mechanic SQL scoping, transactional stock updates, completed-job locking and dashboard aggregates.

---

## Troubleshooting

| Problem | Fix |
| --- | --- |
| `ECONNREFUSED` on start or `npm run migrate` | Start the database: `sudo service mariadb start` |
| Login works but you are logged out immediately | Set `COOKIE_SECURE=false` when using plain `http://localhost` |
| Page looks unstyled or new classes have no effect | Run `npm run build` |
| An icon shows as text | Add the glyph to the Material Symbols subset |
| Need a clean start | Drop the database, re-run the Quick start steps; the admin is recreated |
| Forgot a user's password | An admin resets it from the Users page |

---

## Known limitations

- The first-run admin uses a fixed default password (see [First login](#first-login)).
- Some dashboard widgets still show placeholder figures instead of live data.
- Designed for a single shop on one server; the lockout store is in memory.

---

## License

ISC License © Auto Repair Hub Team