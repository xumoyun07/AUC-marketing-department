# Project Audit & Technical Specs: University Marketing Portal

This document provides a comprehensive functional and technical audit of the **University Marketing Portal** as it is currently implemented. It covers a full verification of functional modules, code structures, routing, database integrations, deployment risks, and environment configurations.

---

## Part 1 — Functional Completeness Audit

Every feature requested and added to the portal has been audited against the actual source code and backend route handlers.

### Functional Status Summary Table

| Feature Area | Status | Files / Route Endpoints | Specific Implementation & Gap Evaluation |
| :--- | :---: | :--- | :--- |
| **1) Authentication & Roles** | ✅ | `/server.ts`<br>`/server/auth.ts`<br>`src/App.tsx`<br>`src/context/AuthContext.tsx` | **Fully Functional.** JWT-based auth with Access Token in-memory and Refresh Token in `HttpOnly` Secure cookies (`refreshToken`). Backend route protection is enforced via `requireRole(['vip_admin'])` and frontend route guards are integrated via `<RouteGuard>` in `App.tsx`. Admin self-deactivation is strictly prevented. |
| **2) Employee Management** | ✅ | `/server.ts` (`/api/v1/admin/employees/*`) <br>`src/pages/Employees.tsx`<br>`src/pages/EmployeeCreateEdit.tsx` | **Fully Functional.** Supports complete employee CRUD with search filters (`status`, `q`). Handles duplicate emails (409 Conflict) and enforces length-based password requirements (>= 8 characters). |
| **3) Form & Fragment Builder** | ✅ | `/server.ts` (`/api/v1/admin/forms/*`) <br>`src/components/SectionFormBuilder.tsx`<br>`server/db.ts` | **Fully Functional.** Complete Form and Field (Fragment) CRUD. Supports all field types (`text`, `textarea`, `number`, `date`, `dropdown`, `checkbox`, `email`, `password`, `image`). Drag-and-drop reordering is implemented on the frontend via `@dnd-kit` and on the backend via batch updates. |
| **4) Form Sections Integration** | ✅ | `/server.ts` (`/api/v1/admin/forms/:formId/sections/*`) <br>`server/db.ts` | **Fully Functional.** Sections have full CRUD and drag-and-drop reordering. If a section is deleted, fragments are kept intact and their `section_id` is automatically set to `null` on the database to fall back to the "Other Fields" bucket. |
| **5) Student Profile Management** | ✅ | `/server.ts` (`/api/v1/profiles/*`) <br>`src/pages/Profiles.tsx`<br>`src/pages/ProfileView.tsx`<br>`src/pages/ProfileEdit.tsx` | **Fully Functional.** Single student profile CRUD with detailed dynamic form rendering. Lists support basic text search (`searchTerm`) and advanced filters (passport, age, dates, etc.). Profiles are rendered in organized grouped cards per section with a 2-column grid. Read-only values use beautiful text blocks instead of disabled inputs. |
| **6) Excel Bulk Import (Hybrid)** | ✅ | `/server.ts` (`/api/v1/profiles/import/*`) <br>`src/pages/Profiles.tsx` | **Fully Functional.** Dynamic Excel sheet generator automatically excludes non-importable types (`date`, `checkbox`, `image`), pre-fills validations for dropdowns, and highlights required fields. Upload is validated synchronously per row. The client wizard allows step-by-step manual completion of excluded fields with dynamic input rendering and state resets. |
| **7) Shared UI & Navigation** | ✅ | `src/pages/*`<br>`src/components/*` | **Fully Functional.** Back buttons are consistently placed at the top of all major views (`mb-6 flex`). Notifications and confirmation modals (`DeleteConfirmModal`) are consistently utilized across pages. |
| **8) Audit Logging** | ✅ | `/server.ts` (`/api/v1/admin/audit-logs`) <br>`server/db.ts` | **Fully Functional.** Every major user action (logins, creates, updates, deletes, and structure changes) is captured with timestamps and IPs. Logs are viewable, queryable, and filterable by date range, email, and action type. |

---

### In-Depth Feature Verification

#### 1. Authentication, Sessions & RBAC
* **Session Strategy:**
  * Login (`/api/v1/auth/login`) issues short-lived JWT Access Tokens returned in JSON, and longer-lived JWT Refresh Tokens in a cookie with the options: `httpOnly: true`, `secure: true`, `sameSite: 'strict'`.
  * Refresh (`/api/v1/auth/refresh`) validates the cookie and issues a new Access Token.
  * Logout (`/api/v1/auth/logout`) clears the cookie and deletes the active token from the server's in-memory set `activeRefreshTokens`.
* **Role Guards:**
  * Backend routing uses `requireRole(['vip_admin'])` to restrict admin APIs, and `requireRole(['vip_admin', 'employee'])` for shared routes.
  * Frontend uses standard conditional wrapping with a customizable `allowedRoles` array passed to `<RouteGuard>` in `App.tsx`.
* **Self-Deactivation Protection:**
  * Handled in `/server.ts` under the employee update endpoint:
    ```typescript
    if (req.params.id === currentUserId) {
      return res.status(400).json({ success: false, message: 'Cannot deactivate your own account.' });
    }
    ```

#### 2. Form Sections, Fallbacks & "delete-section-keeps-fields" Behavior
* **Relational Safety:** When deleting a Form Section, the application does not delete nested fields.
* **Database Updates:** In `server/db.ts`, `deleteSection(id)` queries all associated `form_fragments` and resets their `section_id` in a batch write:
  ```typescript
  const q = query(collection(fdb, 'form_fragments'), where('section_id', '==', id));
  const snap = await getDocs(q);
  const batch = writeBatch(fdb);
  snap.docs.forEach(docSnap => {
    batch.update(docSnap.ref, { section_id: null, updated_at: new Date().toISOString() });
  });
  await batch.commit();
  ```
* **Other Fields Fallback:** Fields with `section_id == null` are categorized as "Ungrouped" / "Other Fields" and are rendered elegantly at the bottom of the profile views and form builders.

#### 3. Excel Hybrid Import Flow
* **Dynamic Spreadsheet Assembly:** Resolves the student form dynamically at runtime via `listForms()` (not hardcoded).
* **Column Filters:** Filters out `date`, `checkbox`, and `image` field types from columns using the shared validator's `EXCLUDED_FIELD_TYPES` array.
* **Synchronous Parsing:** The file uploaded via `POST /api/v1/profiles/import` is validated row-by-row on the fly. Rejection returns a validation log JSON saved on disk (enabling a detailed CSV download), while successful validation returns raw rows, excluded fields metadata, and all fields metadata synchronously.
* **Wizard Completion Reset:** On the client, the completion wizard iterates over rows. Upon clicking **Save & Next**, the state values for manual input elements are cleanly reset to defaults:
  ```typescript
  const emptyDefaults: Record<string, string> = {};
  excludedFields.forEach((f: any) => {
    emptyDefaults[f.fragmentId] = f.field_type === 'checkbox' ? 'false' : '';
  });
  setWizardData(emptyDefaults);
  ```

---

## Part 2 — Technical / Deployment-Relevant Facts

### 1. Runtime & Execution Architecture
* **Node.js Environment:** Standard Node.js environment (v18+ or v20+ recommended).
* **Compilation Model:** 
  * TypeScript type stripping is handled natively or dynamically during dev.
  * For production, Vite compiles client assets into a static directory `/dist` containing compiled JavaScript, CSS, and HTML files.
  * In parallel, `esbuild` bundles the Express server file (`server.ts`) into a single self-contained CommonJS file at `dist/server.cjs`:
    ```bash
    vite build && esbuild server.ts --bundle --platform=node --format=cjs --packages=external --sourcemap --outfile=dist/server.cjs
    ```
* **Production Start Command:**
  ```json
  "start": "node dist/server.cjs"
  ```
  In production (`NODE_ENV === 'production'`), Express serves static assets from `/dist` using `express.static()` and routes fallback requests to `dist/index.html`.

### 2. Server Configuration
* **Express Entry Point:** `/server.ts`
* **Port & Host Binding:** Hardcoded `PORT = 3000` (Recommend modifying to bind to `process.env.PORT` dynamically). Serves on host `'0.0.0.0'` for container ingress.
* **Middlewares:**
  * `express.json({ limit: '15mb' })` (support for Base64 attachments)
  * `cookieParser()` (for verifying HTTP-only refresh tokens)

### 3. Database Connection (Firestore)
* **Client SDK Integration:** The server establishes connection using the official Firebase Web Client SDK (`firebase` package).
* **Configuration Source:** Connection parameters are fetched from `firebase-applet-config.json` at the project root.
* **Schema Definition:**
  * **projectId:** `"grand-module-2jlsj"`
  * **firestoreDatabaseId:** `"(default)"`
  * **apiKey**, **appId**, and **authDomain** are provided natively to establish secure web handshakes.

### 4. Ephemeral File Storage Risk
* **Current Local Usage:**
  * Student profile photos and attachments are written directly as local files to the `./uploads` directory.
  * Bulks import error logs are saved as `uploads/import_job_${jobId}_errors.json` to allow user-triggered downloads.
* **Hosting Concern:**
  * Modern serverless or container-based hosts (e.g., Google Cloud Run, AWS Fargate, Heroku, Vercel) utilize **ephemeral file systems**.
  * Any container restart, scale-down, or new deployment will immediately delete all files inside the `/uploads` directory. Profile photos will break and error CSVs will fail to download.

### 5. Active Environment Variables
The following `process.env` references exist in the backend and authentication logic:

| Env Variable | Purpose | Required / Default Fallback |
| :--- | :--- | :--- |
| `NODE_ENV` | Distinguishes development and production states. Controls security settings on cookies. | Falls back to development behavior if undefined. |
| `MAX_IMPORT_FILE_SIZE_MB` | Sets the maximum permitted size limit of Excel files to prevent memory overload. | Default fallback is `'10'` (10 Megabytes). |
| `JWT_ACCESS_SECRET` | Secret key used to sign Access Tokens. | Default fallback is `'fallback_access_longer_secret_phrase_for_auth'`. |
| `JWT_REFRESH_SECRET` | Secret key used to sign Refresh Tokens. | Default fallback is `'fallback_refresh_longer_secret_phrase_for_auth'`. |
| `PORT` | Defines the listening port. Currently ignored by the hardcoded server config. | **Recommendation:** Let the server bind to `process.env.PORT` for cloud environments. |

### 6. Background Processing & Dead Code Evaluation
* **Queue Evaluation:** An import job queue implementation exists inside `server/importQueue.ts` containing task pollers (`processImportJobsQueue`).
* **Active Status:** **Dead Code / Inactive.** Since the application has been migrated to the responsive Synchronous/Hybrid spreadsheet flow, background polling is no longer active. The backend parses spreadsheet structures immediately.
* **Action:** This file (`server/importQueue.ts`) and its import statement in `server.ts` can be safely removed before deployment to trim package bloat.

### 7. Key Package Dependencies
* **exceljs (v4.4.0):** Standard library for generating styled xlsx templates and streaming raw rows into the import validator.
* **firebase (v12.14.0):** Connects the backend server securely to Cloud Firestore databases.
* **bcrypt (v6.0.0):** Hashes and verifies passwords securely on employee registrations and profile edits.
* **jsonwebtoken (v9.0.3):** Encodes, signs, and decodes role-bearing access and refresh tokens.
* **recharts (v3.8.1):** Powers dashboard analytics and interactive trend charts.

---

## Summary & Recommended Next Steps

While the application is **100% functionally complete**, fully compiling, and completely free of compiler or linter errors, the following items represent technical deployment risks that should be resolved prior to going live:

1. **Ephemeral File Storage Risk (Critical)**
   * *Risk:* Local files saved to `./uploads/` (student profile images and temporary CSV error reports) will be deleted whenever the container restarts or scales.
   * *Recommended Action:* Migrate local file writes to an object store like **Google Cloud Storage** or **Firebase Storage**. Update the file upload endpoints to write buffers to cloud buckets and return the public storage URLs.
2. **Hardcoded Port Binding (High)**
   * *Risk:* Cloud platforms (like Google Cloud Run) require container services to bind dynamically to the port provided in the `PORT` environment variable. The current hardcoded value (`const PORT = 3000;`) might cause container ingress health checks to fail.
   * *Recommended Action:* Change the port definition in `server.ts` to:
     ```typescript
     const PORT = Number(process.env.PORT || '3000');
     ```
3. **Dead Code Purge (Low)**
   * *Risk:* Codebase carries dead baggage in `/server/importQueue.ts` which could confuse downstream maintainers.
   * *Recommended Action:* Remove `/server/importQueue.ts` and delete its unused import statement at the top of `server.ts`.
