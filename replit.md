# AUC-MKT — Alfa University College Marketing Repository

A private internal web application for Alfa University College's Marketing Department. It is a student profile repository with role-based access (VIP/Staff), bilingual UI (English/Bahasa Malaysia), and server-rendered pages.

## Run & Operate

- `pnpm --filter @workspace/auc-mkt run dev` — run the MKT app (port 19965, auto-restarts on file changes)
- `pnpm --filter @workspace/api-server run dev` — run the API server (port 5000)
- Required env: `SESSION_SECRET` — set in Replit secrets

## Stack

- Node.js 24 CJS (no TypeScript, no frontend build step)
- Express 5, EJS (server-rendered, two-pass layout)
- SQLite via `node-sqlite3-wasm` (pure WASM — no native compilation)
- Sessions: `express-session` + `session-file-store` (stored in `data/sessions/`)
- Auth: `bcryptjs`, CSRF tokens, rate limiting
- Export: `exceljs` (XLSX), CSV via `papaparse`
- File uploads: `multer` (photos in `uploads/photos/`, CSV in `uploads/csv/`)

## Where things live

```
artifacts/auc-mkt/
  src/
    server.js          — Express app entry point
    db.js              — SQLite wrapper (node-sqlite3-wasm + better-sqlite3 shim)
    seed.js            — Seeds VIP director account on first run
    i18n.js            — EN/MS translations
    render.js          — Two-pass EJS layout renderer (res.renderPage)
    middleware/
      auth.js          — requireStaff, requireVIP, audit helpers
    lib/
      security.js      — helmet, rate limiters, CSRF
      formSchema.js    — Dynamic field schema (student/staff)
      export.js        — XLSX export helpers
      csv.js           — CSV import parser/validator
    routes/
      auth.js          — /login, /logout, /lang, /auth/change-password
      students.js      — /students CRUD + export + CSV import
      vip.js           — /vip/staff, /vip/schema/*, /vip/settings
      analytics.js     — /analytics
      account.js       — /account/profile, /account/password
    views/
      layout.ejs       — Shell with sidebar + topnav
      partials/        — sidebar.ejs, topnav.ejs, flash.ejs
      auth/            — login.ejs, change-password.ejs
      students/        — list.ejs, add.ejs, edit.ejs, view.ejs, import.ejs
      vip/             — staff-list.ejs, staff-form.ejs, student-schema.ejs, staff-schema.ejs, settings.ejs
      account/         — profile.ejs, password.ejs
      analytics/       — index.ejs
  public/
    css/app.css        — Full branded CSS, dark mode, responsive
    js/app.js          — Theme toggle, sidebar, misc client JS
  data/
    mkt.db             — SQLite database (auto-created)
    sessions/          — Session files (auto-created)
  uploads/             — User-uploaded files (auto-created)
```

## Architecture decisions

- **node-sqlite3-wasm** instead of `better-sqlite3`: Node 24 ABI 137 has no prebuilt binary for better-sqlite3 and node-gyp fails in this environment. WASM SQLite is pure JS, zero compilation.
- **session-file-store** instead of `connect-sqlite3`: avoids the `sqlite3` native dependency for sessions.
- **Two-pass EJS rendering**: `res.renderPage(view, data)` renders the view to a string via `ejs.renderFile`, then injects it as `body` into `layout.ejs`. This gives a true layout wrapper without Express-Layouts or similar packages.
- **Dynamic form schemas**: Student and staff field definitions live in the `form_schemas` table as JSON. VIP users can add/remove/reorder fields at runtime through the schema editor.
- **CSRF**: All POST forms include a `_csrf` hidden field; the middleware validates it for all non-GET requests.

## Product

- **Students**: Add, view, edit, delete student profiles (prospective/current/alumni). Full-text search, field filters, pagination. Export to XLSX (all, filtered, selected, single). CSV bulk import with preview and validation.
- **Analytics**: Breakdown charts and counts by category, field values, and date.
- **VIP**: Manage staff accounts (add/edit/disable). Edit student and staff form schemas. Configure app name and accent colour.
- **Account**: Profile photo, name, language, theme. Change password.
- **Bilingual**: Toggle EN/MS at any time; preference saved per-user.
- **Dark mode**: Toggle per-user, persisted via localStorage.

## User preferences

- Stack: plain Node.js CJS with Express 5 + EJS (no TypeScript, no Vite, no React for this artifact)
- VIP seed: `director@alfa.edu.my` / `Director@2026`

## Gotchas

- **Do NOT use `better-sqlite3`** — Node 24 ABI 137 has no prebuilt and gyp fails. Always use `node-sqlite3-wasm`.
- **Route order in students.js**: `/students/import` must be registered BEFORE `/students/:id` to avoid the wildcard swallowing it.
- The db.js `prepare()` shim wraps node-sqlite3-wasm statements to look like better-sqlite3. When calling with no params, pass nothing (not `undefined`).
- `db.exec()` splits on `;\n` and runs each statement individually — node-sqlite3-wasm's `run()` does not handle multi-statement strings.

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
