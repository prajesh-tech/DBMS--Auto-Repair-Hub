# AGENTS.md
 
## Project overview
 
**Auto Repair Hub** is a DBMS course project for running an auto repair shop (customers, cars, employees, parts, service jobs, invoices, analytics). An Express 4 API with raw SQL on MySQL/MariaDB (`mysql2`) uses JWT auth in HttpOnly cookies. The frontend is vanilla HTML/JS in `public/` with Tailwind: no framework, no bundler.
 
Read when relevant (if a spec disagrees with the code, the code wins; fix the spec in the same change):
- Setup and usage: `README.md`
- Any UI change: `design.md` ("Fidelity Modern" design system)
- Behavior or structure changes: `.spec/` (product, architecture, api, database, security, testing)
- Security work: the review doc "Auto Repair Hub: Frontend and Security Review" (ask for it if you cannot find it)
 
## Commands
 
```bash
npm install
cp .env.example .env                           # fill in real values; never commit .env
mysql -u <user> -p < database/schema.sql       # local dev database only
npm run seed                                   # demo users and data; dev only
npm run dev                                    # nodemon on src/server.js
npm start                                      # production start
npm test                                       # jest --detectOpenHandles --forceExit
npm test -- tests/<resource>.test.js           # single test file
```
 
No build, lint or typecheck command is documented. Check `package.json` before running or claiming one.
 
## Code conventions
 
**Backend**
- JS style: 2-space indentation, `const`/`let`, single quotes. Match existing naming.
- Route files hold only path, middleware and controller. SQL lives in `src/controllers/`.
- Wrap `async` controllers so errors reach `src/middleware/errorMiddleware.js`; never swallow them.
- Validate every body, query and param with rules in `src/middleware/validationMiddleware.js`. Reject unknown roles and statuses.
- Use `?` placeholders for all SQL values. Whitelist `ORDER BY` columns and directions; whitelist or integer-validate `LIMIT`.
- Keep JSON response shapes consistent. Status codes: 400 validation, 401 unauthenticated, 403 forbidden, 404 missing, 409 conflict.
- On 5xx, log details server-side; never send `err.message`, SQL errors or stacks to the client.
- Read config and secrets through `src/config/env.js`, with no fallback secrets.
- Use `DECIMAL` for money.
 
**Auth**
- Roles: `admin`, `staff`, `mechanic`. Every API route needs `verifyToken` plus an explicit role check (`src/middleware/authMiddleware.js`).
- `/api/auth/login` is the only public route. If token refresh requires an exception, confirm how the existing route authenticates; do not add new exceptions.
- Take identity from the verified token, never from `role`, `user_id` or `employee_id` in the body. Re-check the database where it matters.
- Keep tokens in HttpOnly, SameSite cookies: never in URLs, JSON bodies, `localStorage` or `sessionStorage`.
- Only admins create accounts. A request must never choose its own privilege level.
- Keep rate limiters on login and refresh; add one to any new auth endpoint.
- Hash passwords with bcrypt. Never log or return hashes.
 
**Frontend**
- Make API calls only through `public/js/api.js` (cookies, 401 refresh, redirects).
- Put page scripts in `public/js/<page>.js`, styles in `public/css/`. No inline `<script>` or `onclick`; use `addEventListener` or `data-action` delegation (keeps a strict CSP possible).
- Escape dynamic HTML with the shared `escapeHTML` (covers `& < > " '`); prefer `textContent`. Reuse the shared toast and modal; never copy helpers into pages.
- Use existing color tokens and CSS variables; add no inline hex colors.
- Hide page content until auth resolves; redirect unauthorized roles before rendering.
- Every list view needs loading, empty and error states.
- Accessibility: `aria-label` on icon-only buttons; `<caption>` and `scope="col"` on tables; modals trap and restore focus; toasts use `aria-live="polite"`; visible `:focus-visible`.
- Check layouts at 360, 768 and 1280px. Wide tables scroll inside their own container.
- Pin exact third-party script versions, prefer self-hosting, add integrity hashes for CDN files.
- No UI images over about 100 KB, duplicate font links or runtime CSS compilation in production.
 
## Testing
 
- Jest + Supertest in `tests/`: one file per resource, plus auth and database tests.
- For each new or changed endpoint, cover success, validation failure, 401 without a cookie and 403 for the wrong role (where applicable).
- Every security fix needs a regression test showing the bad behavior is rejected.
- Tests must not depend on production-like seeded data or leave data behind.
- If no database is available for tests that need one, report them as not run.
 
## Boundaries
 
✅ **Always do**
- Enforce authorization on the server; a hidden button or page is not access control.
- Make small, focused changes; do not refactor unrelated code alongside them.
- Update `README.md` and `.spec/` when behavior changes. Document only what is implemented.
 
⚠️ **Ask first**
- Database schema changes.
- New dependencies not explicitly required by the task.
- Public API changes (routes, request or response shapes, role access).
 
🚫 **Never do**
- Commit `.env`, or hardcode secrets or credentials.
- Put default passwords in code, UI, console output or docs.
- Run `DROP`, `TRUNCATE` or mass `DELETE` outside a local dev database, or point tests at a shared one.
- Delete or weaken a test to get a pass. If a test encodes insecure behavior, correct it and explain why.
- Copy a pattern you know is flawed, or reintroduce an issue from the security review.
 
## Gotchas
 
- There are two `server.js` files. Check `package.json`, then edit the active entry point (`src/server.js`), not the top-level one.
- An approved schema change must update `database/schema.sql`, `database/seed.js` and `.spec/database-spec.md`.
- Keep database ENUMs, validators and `ALLOWED_ROLES` identical; a mismatch has caused insert errors before.
- Required env var names are defined by `.env.example` and `src/config/env.js`; read both before setup.
 
## Definition of done
 
- [ ] `npm test` passes, with new or updated tests for the change (or state exactly why it could not run)
- [ ] Every new or changed protected route has a server-side role check
- [ ] All SQL parameterized, all input validated, all inserted HTML escaped
- [ ] No secrets, default passwords or tokens in code, logs, URLs or UI
- [ ] No inline event handlers or scripts added
- [ ] UI changes checked at 360, 768 and 1280px
- [ ] Docs and specs match behavior
- [ ] Final message lists files changed, what was verified and what was not
 