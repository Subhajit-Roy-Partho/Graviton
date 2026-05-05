# Public Release Guide — Graviton

This document describes every change made to prepare the `Graviton` folder for open-source publication, explains the rationale behind each decision, and provides a step-by-step workflow for keeping the `public` branch up to date as development continues on `main`.

---

## Table of Contents

1. [Branch Strategy](#1-branch-strategy)
2. [What Was Changed and Why](#2-what-was-changed-and-why)
   - 2.1 [Credentials and Authentication](#21-credentials-and-authentication)
   - 2.2 [Institution Identity Removal](#22-institution-identity-removal)
   - 2.3 [API Response Sanitization](#23-api-response-sanitization)
   - 2.4 [File Upload Security](#24-file-upload-security)
   - 2.5 [Debug Surface Removal](#25-debug-surface-removal)
   - 2.6 [Mock Data Anonymization](#26-mock-data-anonymization)
   - 2.7 [Infrastructure Leaks](#27-infrastructure-leaks)
   - 2.8 [New Files Added](#28-new-files-added)
   - 2.9 [Files Deleted](#29-files-deleted)
3. [What Was Deliberately Left Unchanged](#3-what-was-deliberately-left-unchanged)
4. [Merging Future Changes from `main` into `public`](#4-merging-future-changes-from-main-into-public)
   - 4.1 [Standard Merge Workflow](#41-standard-merge-workflow)
   - 4.2 [Conflict Resolution Guide](#42-conflict-resolution-guide)
   - 4.3 [Files That Will Always Conflict](#43-files-that-will-always-conflict)
5. [Checklist Before Every Public Merge](#5-checklist-before-every-public-merge)
6. [Things That Must Never Appear in `public`](#6-things-that-must-never-appear-in-public)
7. [How to Add New Features Without Leaking Sensitive Data](#7-how-to-add-new-features-without-leaking-sensitive-data)
8. [Environment Setup for Deployers](#8-environment-setup-for-deployers)
9. [Ongoing Security Considerations](#9-ongoing-security-considerations)

---

## 1. Branch Strategy

The repository uses two long-lived branches:

| Branch   | Purpose | Who touches it |
|----------|---------|----------------|
| `main`   | Internal development. May contain institution-specific identifiers, real Canvas IDs, developer emails, and other information appropriate only for the original team. | Development team |
| `public` | Sanitized version for open-source publication. All sensitive identifiers replaced with generic equivalents. | Maintained by merging `main` → `public` and re-applying sanitization changes. |

**The `public` branch is never merged back into `main`.** It is a one-way derivative. All feature development happens on `main` (or feature branches off `main`); `public` only ever receives forward-merges from `main`.

The `public` branch was created from commit `535e90e` (the tip of `main` at the time of initial sanitization) and diverges from it with a single sanitization commit: `9e17536`.

---

## 2. What Was Changed and Why

### 2.1 Credentials and Authentication

#### Guest backdoor account — `Graviton/src/lib/authOptions.ts`

**What was there:**
```typescript
if (credentials.username === 'guest' && credentials.password === 'guest') {
  return {
    id: 'guest',
    name: 'Guest User',
    email: 'guest',
    role: 'student',
    section: 'Guest'
  };
}
```

**What was done:** The entire `if` block was removed.

**Why:** This was a hardcoded backdoor that allowed anyone — including unauthenticated users who simply knew the username `guest` and password `guest` — to enter the system as a student. In a public repo, this pattern is visible to every reader. Even if the production instance is not currently deployed, the code signals to anyone cloning the repository that a bypass exists, and it would be trivially enabled if someone deployed the code without noticing.

---

#### Guest login flow — `Graviton/src/lib/AuthContext.tsx`

**What was there:** A dedicated `if (username === 'guest')` block inside `PasswordAuthContent.login()` that called `signIn('credentials', { username: 'guest', password: 'guest' })`, and the mock auth alert `'User not found (try: student1, ta1, prof)'`.

**What was done:**
- The `if (username === 'guest')` branch (lines 153–165) was removed entirely.
- The alert message was changed from `'User not found (try: student1, ta1, prof)'` to `'User not found. Please check your username.'`

**Why:** The guest block was the client-side trigger for the backdoor removed above — removing one without the other would leave a dead call path that future developers might inadvertently re-enable. The alert message enumerated valid test usernames, which confirms to an attacker which usernames exist in the mock user store.

---

#### Guest login button — `Graviton/src/app/page.tsx`

**What was there:** A `handleGuestLogin` function and a "Continue as guest" `<button>` in the login form that called `login('guest', '')`.

**What was done:** Both removed.

**Why:** With the backend backdoor and the client-side `AuthContext` flow removed, this button would throw an error. More importantly, the button was a UI-level invitation to bypass authentication that should not exist in a shared codebase.

---

#### Guest section skip in submission service — `Graviton/src/lib/submissionService.ts`

**What was there:**
```typescript
if (submission.section === 'Guest') {
  console.log('[SubmissionService] Guest user (or no section). Skipping server sync.');
  return { synced: false, savedAt: timestamp, error: 'Guest Mode: Saved locally only' };
}
```

**What was done:** The block was removed.

**Why:** This was the third leg of the guest system — it prevented submission syncing for guest-section users. With the account type removed, this is dead code that also happens to reveal an internal section value (`'Guest'`) that has special programmatic meaning.

---

### 2.2 Institution Identity Removal

The following files contained explicit references to "Arizona State University", "ASU", or "PHY 113". In a private internal tool these are contextually appropriate. In a public open-source repository they:

- Identify the institution publicly, which may not be desired by that institution
- Anchor the tool to one specific course in a way that discourages adoption elsewhere
- Expose the developer's institutional email address

#### Files changed and what was replaced

| File | Old text | New text |
|------|----------|----------|
| `src/app/layout.tsx` | `'Graviton \| ASU Physics Labs'` | `'Graviton \| Physics Labs'` |
| `src/app/layout.tsx` | `'Internal tool for Arizona State University physics lab worksheets…'` | `'Open-source platform for physics lab worksheets…'` |
| `src/app/page.tsx` | `<span>ASU PHY 113</span>` (eyebrow) | `<span>Physics Lab Platform</span>` |
| `src/app/page.tsx` | `'This tool is used for Arizona State University physics labs…'` | Removed institution name |
| `src/app/page.tsx` | `'Built for course work inside PHY 113.'` | `'Built for course work inside physics labs.'` |
| `src/app/how-it-works/page.tsx` | `'Used by Arizona State University PHY 113 course staff and students'` | `'Designed for course staff and students in physics lab courses'` |
| `src/app/how-it-works/page.tsx` | `'How the PHY 113 lab workflow is organized.'` | `'How the physics lab workflow is organized.'` |
| `src/app/info/page.tsx` | `'Arizona State University PHY 113 lab sections'` (facts list) | `'Physics lab sections across course offerings'` |
| `src/app/info/page.tsx` | `'Internal tool for ASU physics labs.'` (heading) | `'Open-source physics lab management platform.'` |
| `src/app/info/page.tsx` | `'…inside Arizona State University physics labs…'` | `'…for physics lab course operations.'` |
| `src/app/info/page.tsx` | `<a href="mailto:sroy85@asu.edu">sroy85@asu.edu</a>` | Removed |
| `src/app/info/page.tsx` | `<span>Arizona State University</span>` | Removed |
| `src/components/Navbar.tsx` | `<small>ASU PHY 113</small>` | `<small>Physics Labs</small>` |
| `src/components/Footer.tsx` | `<span>ASU PHY 113</span>` (kicker) | `<span>Graviton</span>` |
| `src/components/Footer.tsx` | `'Internal tool for Arizona State University students…'` | `'Open-source platform for students…'` |
| `src/components/Footer.tsx` | `<a href="mailto:sroy85@asu.edu">sroy85@asu.edu</a>` | Removed |
| `src/components/Footer.tsx` | `<span>Arizona State University</span>` | Removed |
| `src/components/Footer.tsx` | `'Arizona State University physics lab tool.'` (legal row) | `'Open-source physics lab platform.'` |

**Important:** The developer credits ("Developed by Subhajit Roy", "Extended by Reuben Roy") were retained in both `Footer.tsx` and `info/page.tsx`. These are accurate attributions that belong in a public open-source project. Only the institutional affiliation and email were removed.

---

### 2.3 API Response Sanitization

#### User sync POST response — `Graviton/src/app/api/user/sync/route.ts`

**What was there:**
```typescript
return NextResponse.json({
  success: true,
  message: wasExisting ? 'User updated successfully' : 'User created successfully',
  user: verifyResult.rows[0],      // ← entire database row
  wasExisting,
  previousData: existingUser        // ← entire previous database row
});
```

**What was done:**
```typescript
const row = verifyResult.rows[0] as any;
return NextResponse.json({
  success: true,
  message: wasExisting ? 'User updated successfully' : 'User created successfully',
  user: { id: row.id, username: row.username, name: row.name, role: row.role },
  wasExisting,
  // previousData removed
});
```

**Why:** Returning raw database rows exposes every column that exists in the `users` table to the client, including any future columns that might be added (e.g., `password_hash`, internal flags, Canvas tokens). The `previousData` field additionally exposed a snapshot of the user record from before the update, which is never needed by any client feature and represents a gratuitous data leak. The API now returns only the four fields the UI actually uses.

---

#### User sync GET response — `Graviton/src/app/api/user/sync/route.ts`

**What was there:**
```typescript
sql: 'SELECT * FROM users WHERE canvas_user_id = ?'
// ...
return NextResponse.json({
  sessionUser: sessionUser,   // ← full session object
  dbUser: row,                // ← full database row
  // ...
});
```

**What was done:**
- Query changed to `SELECT id, username, name, role FROM users WHERE canvas_user_id = ?`
- Response returns only `{ id, name, role }` from `sessionUser` and `{ id, username, name, role }` from `dbUser`

**Why:** `SELECT *` is a forward-compatibility hazard. If a new sensitive column is added to the `users` table, it would immediately be returned to clients through this endpoint without any conscious decision being made. Explicit column selection is the correct pattern for any API endpoint that returns user data.

---

#### Error response sanitization — `Graviton/src/app/api/user/sync/route.ts`

**What was there:**
```typescript
return NextResponse.json({
  error: 'Internal Server Error',
  details: (error as Error).message   // ← raw exception message
}, { status: 500 });
```
And in the GET handler's database error catch:
```typescript
return NextResponse.json({
  error: 'Database error',
  details: (dbErr as Error).message   // ← raw database error
}, { status: 500 });
```

**What was done:** All `details` fields removed from 500 responses. Errors are logged server-side with `console.error` but only a generic message is returned to the client.

**Why:** Raw exception messages from database clients frequently contain SQL snippets, table names, column names, constraint names, and connection string fragments. This information is invaluable to an attacker profiling the system and completely useless to a normal user.

---

### 2.4 File Upload Security

#### Syllabus upload — `Graviton/src/app/api/admin/labs/[labId]/syllabus/route.ts`

**What was there:** The endpoint accepted any file of any size and any MIME type, passing the user-supplied `file.name` and `file.type` directly to the storage layer.

**What was done:**
```typescript
const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);
const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50 MB

// Size check
if (file.size > MAX_FILE_SIZE) {
  return NextResponse.json({ error: 'File exceeds the 50 MB size limit.' }, { status: 413 });
}

// Type check
if (!ALLOWED_MIME_TYPES.has(mimeType)) {
  return NextResponse.json({ error: 'File type not allowed. Only PDF and Word documents are accepted.' }, { status: 415 });
}

// Filename sanitization
const safeFileName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
```

**Why:** Unrestricted file uploads are consistently ranked in the OWASP Top 10. Without validation: an attacker with TA or professor credentials could upload arbitrarily large files to exhaust storage; an executable file disguised with a benign MIME type could be stored and later served; a filename containing path traversal sequences (e.g., `../../etc/passwd`) could escape the intended storage path.

---

#### Asset upload — `Graviton/src/app/api/admin/labs/[labId]/assets/route.ts`

**What was done:** Same pattern as above, with an expanded allowlist appropriate for lab assets:
```typescript
const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/png', 'image/jpeg', 'image/webp',
  'text/plain', 'application/yaml', 'text/yaml',
]);
```

---

### 2.5 Debug Surface Removal

#### Debug page — `Graviton/src/app/debug/user-sync/page.tsx`

**What was there:** A 218-line interactive debug UI at `/debug/user-sync` that displayed:
- Full session user object (ID, email, name, role)
- Full database user record (ID, username, name, role, canvas_user_id)
- Whether the session ID and database ID matched
- Raw JSON from sync operations
- A "Previous Data" expandable section showing the pre-update user record

**What was done:** The page was replaced with a single-line redirect to `/`:
```typescript
import { redirect } from 'next/navigation';
export default function UserDebugPage() {
  redirect('/');
}
```

**Why:** Debug pages that expose internal state are a common information disclosure vector. Although the underlying API endpoints do check for authentication, the page itself was accessible to any logged-in user regardless of role (the middleware did not previously cover `/debug`). The page presented a UI that made it trivially easy to inspect and compare session and database state — useful for developers, but providing reconnaissance data to any user who discovered the route.

The route itself is kept (as a redirect rather than deleted) to avoid 404s if the URL is cached anywhere, and because the `/api/user/sync` endpoint it called remains functional for the application's own use.

---

#### Middleware coverage — `Graviton/src/middleware.ts`

**What was done:** Added `/debug/:path*` and `/api/user/:path*` to the `matcher` array.

**Why:** The debug route and the user sync API were not previously covered by the auth middleware matcher. This meant that even without the `withAuth` wrapper logic running, unauthenticated requests to these paths would reach the route handlers directly. While the route handlers themselves check `getServerSession`, defense in depth requires the middleware to also gate these paths.

---

### 2.6 Mock Data Anonymization

#### Mock user names — `Graviton/src/lib/store.ts`

**What was there:**
```typescript
const MOCK_USERS: User[] = [
  { id: 's1', username: 'student1', name: 'Alice Student', role: 'student', section: 'A', groupId: 1, ociId: 'ocid.user.mock.1' },
  { id: 's2', username: 'student2', name: 'Bob Peer',      role: 'student', section: 'A', groupId: 1, ociId: 'ocid.user.mock.2' },
  { id: 's3', username: 'student3', name: 'Charlie Other', role: 'student', section: 'B', groupId: 2 },
  { id: 't1', username: 'ta1',      name: 'Tom TA',        role: 'ta',      assignedSections: ['A'] },
  { id: 'p1', username: 'prof',     name: 'Dr. Professor', role: 'professor' },
];
```

**What was done:**
```typescript
const MOCK_USERS: User[] = [
  { id: 's1', username: 'student1', name: 'Demo Student 1', role: 'student', section: 'A', groupId: 1 },
  { id: 's2', username: 'student2', name: 'Demo Student 2', role: 'student', section: 'A', groupId: 1 },
  { id: 's3', username: 'student3', name: 'Demo Student 3', role: 'student', section: 'B', groupId: 2 },
  { id: 't1', username: 'ta1',      name: 'Demo TA',        role: 'ta',      assignedSections: ['A'] },
  { id: 'p1', username: 'prof',     name: 'Demo Professor', role: 'professor' },
];
```

**Why:** Human-looking names (`Alice`, `Bob`, `Charlie`, `Tom`) in a codebase raise the question of whether they represent real people. If the names were ever copy-pasted from a real roster — a common workflow during development — publishing them would violate those individuals' privacy. `ociId` values of the form `ocid.user.mock.*` expose that the infrastructure uses Oracle Cloud Infrastructure (OCI) for identity, which is unnecessary information to broadcast publicly.

---

### 2.7 Infrastructure Leaks

#### Database URL logging — `Graviton/src/lib/db.ts`

**What was there:**
```typescript
console.log(`[DB] Connecting to database at ${url}`);
```

**What was done:** Line removed.

**Why:** In a development environment `url` is `file:local-dev.db` — harmless. In production it is a full Turso connection string of the form `libsql://your-db-name.turso.io`. If this string appears in application logs (e.g., Vercel function logs, CloudWatch, Datadog) it can leak the database hostname and, in some configurations, embedded credentials. There is no operational benefit to logging the URL at every cold start since the application will fail immediately if the connection is invalid.

---

### 2.8 New Files Added

#### `Graviton/.env.example`

A complete, well-documented environment variable template was created. It covers every variable the application reads, with safe placeholder values and comments explaining where to obtain each value.

```
TURSO_DATABASE_URL=libsql://your-database-name.turso.io
TURSO_AUTH_TOKEN=your-turso-auth-token
NEXTAUTH_SECRET=your-nextauth-secret-min-32-chars
NEXTAUTH_URL=http://localhost:3000
CANVAS_BASE_URL=https://your-institution.instructure.com
CANVAS_API_TOKEN=your-canvas-api-token
CANVAS_COURSE_ID=your-canvas-course-id
# NEXT_PUBLIC_USE_MOCK_AUTH=false
```

The `NEXT_PUBLIC_USE_MOCK_AUTH` line is commented out by default to make the safe state (disabled) the default state. The comment explains it is development-only.

**Note:** The Graviton `.gitignore` pattern `.env*` would normally suppress this file. It was force-added with `git add -f` because `.env.example` contains no real secrets and is the standard convention for documenting required environment variables in open-source projects.

---

### 2.9 Files Deleted

#### `Graviton/src/lib/store.ts.bak`

This was an old backup of `store.ts` that had been committed to the repository. It contained:
- The original mock user names (`Alice Student`, `Bob Peer`, `Tom TA`, `Dr. Professor`)
- `ociId` fields revealing OCI infrastructure
- An older, shorter version of the lab data store

Backup files (`*.bak`) should never be committed to version control — they create confusion about which file is authoritative and in this case preserved data that had been intentionally cleaned from the main file.

---

## 3. What Was Deliberately Left Unchanged

The following were reviewed and left as-is, with reasoning:

| Item | Location | Reason not changed |
|------|----------|--------------------|
| Canvas integration code | `src/lib/canvasApi.ts` | All credentials are read from environment variables (`CANVAS_BASE_URL`, `CANVAS_API_TOKEN`, `CANVAS_COURSE_ID`). No hardcoded values. The code itself is a legitimate feature. |
| Mock auth `NEXT_PUBLIC_USE_MOCK_AUTH` feature | `src/lib/mockAuth.ts`, `src/middleware.ts` | The capability to run in mock mode is a legitimate development feature. The `.env.example` documents it as development-only. The risk is an operator misconfiguring production — not a code-level vulnerability. |
| Lab content in `store.ts` | `src/lib/store.ts` | The lab definitions (Archimedes' principle, Hooke's Law, waves, etc.) are standard undergraduate physics curriculum. They are the demonstration content for the platform and appropriate for a public repository. |
| SQL injection protections | All API routes | Already using parameterized queries throughout. No changes needed. |
| Role-based access control | All API routes + middleware | Already implemented correctly. Students cannot access TA/professor routes. |
| `NEXTAUTH_SECRET` handling | `src/lib/authOptions.ts` | NextAuth reads this from the environment automatically. No code change needed; the `.env.example` documents that a strong random value is required. |
| Session timeout (24 hours) | `src/lib/authOptions.ts` | Reasonable for a lab tool where students may need to work across a multi-hour session. Not a public-facing security risk. |

---

## 4. Merging Future Changes from `main` into `public`

### 4.1 Standard Merge Workflow

When new features or bug fixes land on `main` and you want to bring them into `public`, follow this process:

```bash
# 1. Make sure your local branches are up to date
git checkout main
git pull origin main

git checkout public
git pull origin public

# 2. Merge main into public
git merge main --no-ff -m "merge: sync public with main (YYYY-MM-DD)"

# 3. Resolve conflicts (see section 4.2 below)

# 4. Run the pre-merge checklist (see section 5)

# 5. Push
git push origin public
```

Using `--no-ff` (no fast-forward) creates a merge commit even when one is not strictly necessary. This makes the history of `public` easy to read — every sync from `main` is a clearly labeled event.

**Never rebase `public` onto `main`.** Rebasing rewrites history and would destroy the sanitization commit `9e17536`, making it impossible to audit what was changed and why.

---

### 4.2 Conflict Resolution Guide

Conflicts will happen in the files listed in section 4.3. When they do, the correct resolution is always: **keep the `public` branch version of the sensitive content, and keep the `main` branch version of the functional logic**.

Concretely, for each conflict type:

**Authentication conflicts (`authOptions.ts`, `AuthContext.tsx`):**
- Keep: the removal of the guest backdoor account
- Merge in: any new auth providers, session configuration changes, or JWT callback changes from `main`
- Watch for: any new hardcoded credentials, test accounts, or bypass mechanisms added to `main`

**UI copy conflicts (`page.tsx`, `info/page.tsx`, `how-it-works/page.tsx`, `Navbar.tsx`, `Footer.tsx`, `layout.tsx`):**
- Keep: the generic, institution-neutral wording
- Merge in: any redesigns, new sections, new links, or new features from `main`
- Watch for: any re-introduction of "ASU", "PHY 113", "Arizona State University", or developer emails

**Mock data conflicts (`store.ts`):**
- Keep: the `Demo Student 1/2/3`, `Demo TA`, `Demo Professor` names and the absence of `ociId` fields
- Merge in: any new mock labs, new lab fields, or structural changes from `main`
- Watch for: real names, real OCI IDs, or any other identifiable data added to `main`

**API route conflicts (`sync/route.ts`, any new API routes):**
- Keep: the selective field return (`{ id, username, name, role }` only), the absence of `details` in error responses, the explicit column list in SELECT queries
- Merge in: any new functionality, query changes, or bug fixes from `main`
- Watch for: any `SELECT *`, any `details: error.message` patterns, any `previousData` returns

---

### 4.3 Files That Will Always Conflict

These files were directly modified for the `public` branch and will likely conflict on every merge from `main`. Plan for manual resolution each time:

| File | Nature of conflict |
|------|--------------------|
| `src/lib/authOptions.ts` | Guest block removal vs. any future auth changes |
| `src/lib/AuthContext.tsx` | Guest flow removal + alert text vs. any future auth UI changes |
| `src/app/page.tsx` | Institution text removal + guest button removal vs. any home page redesigns |
| `src/app/info/page.tsx` | Institution text + email removal vs. any info page updates |
| `src/app/how-it-works/page.tsx` | Institution text removal vs. any guide page updates |
| `src/components/Navbar.tsx` | "Physics Labs" subtitle vs. any navbar changes |
| `src/components/Footer.tsx` | Institution text + email removal vs. any footer changes |
| `src/app/layout.tsx` | Metadata copy vs. any layout changes |
| `src/lib/store.ts` | Anonymized mock user names vs. any new mock data additions |
| `src/app/debug/user-sync/page.tsx` | Redirect-only page vs. any debug UI changes (should always stay as redirect) |
| `src/app/api/user/sync/route.ts` | Sanitized responses vs. any sync logic changes |

---

## 5. Checklist Before Every Public Merge

Run through this checklist before pushing a merge from `main` into `public`. Each item is a category of risk introduced by common development patterns.

### Credential and Secret Check
- [ ] No hardcoded API keys, tokens, or passwords in any file
- [ ] No new test accounts with known passwords (like `guest`/`guest`)
- [ ] No environment variable values committed (only references like `process.env.X`)
- [ ] `.env.example` updated if new environment variables were added to the codebase

### Institution Identity Check
- [ ] No "ASU", "Arizona State University", or "PHY 113" in any `.tsx`/`.ts` file
- [ ] No `@asu.edu` email addresses in any source file
- [ ] No institution-specific Canvas course IDs or assignment IDs hardcoded

### API Response Safety Check
- [ ] No API route returns `SELECT *` results directly to the client
- [ ] No `details: error.message` in 500 responses
- [ ] No raw database row objects returned without field filtering

### Mock Data Check
- [ ] `MOCK_USERS` in `store.ts` still uses `Demo Student 1/2/3`, `Demo TA`, `Demo Professor`
- [ ] No `ociId` or other infrastructure-specific fields in mock data
- [ ] No `store.ts.bak` or similar backup files committed

### File Upload Check
- [ ] Upload routes still enforce the MIME type allowlist
- [ ] Upload routes still enforce the 50 MB size cap
- [ ] Filenames are still sanitized before passing to storage

### Debug Surface Check
- [ ] `src/app/debug/user-sync/page.tsx` is still a single-line redirect
- [ ] No new debug pages or endpoints added without auth protection
- [ ] `/debug/:path*` and `/api/user/:path*` still present in `src/middleware.ts` matcher

### Infrastructure Check
- [ ] No system-specific file paths (e.g., `/home/username/...`) committed
- [ ] No `console.log` statements that print environment variable values or connection strings

---

## 6. Things That Must Never Appear in `public`

This is an absolute list. If any item below is found in a merge candidate, reject it and fix `main` before merging.

| Category | Examples |
|----------|---------|
| Real API keys or tokens | Anthropic, Canvas, Turso, OpenAI, or any other service token |
| Real passwords or hashes | Any `bcrypt` hash of a real password, any plaintext password |
| Hardcoded backdoor accounts | Any `if (username === 'x' && password === 'y')` pattern |
| Student personally identifiable information | Real student names, emails, IDs, or grades |
| Institution-specific Canvas IDs | Real `course_id` or `assignment_id` values from the LMS |
| Developer personal email addresses | `@asu.edu`, `@gmail.com`, or any other real address |
| System file paths with usernames | `/home/nav/...`, `/Users/indraniroy/...` |
| Backup files | `*.bak`, `*.orig`, `*.old` |
| Raw database error messages exposed to clients | `details: (error as Error).message` in HTTP responses |
| Rubric answer keys | Any file containing expected answers, accepted value ranges, or scoring criteria for active assessments |

---

## 7. How to Add New Features Without Leaking Sensitive Data

When developing a new feature on `main` that will eventually be merged into `public`, follow these patterns from the start to minimize merge conflicts and the risk of accidentally publishing sensitive data.

### Use environment variables for all institutional configuration
```typescript
// Good — works in both main and public
const CANVAS_COURSE_ID = process.env.CANVAS_COURSE_ID || '';

// Bad — will need to be sanitized before public merge
const CANVAS_COURSE_ID = '237060';
```

### Use generic placeholder text in UI copy
```typescript
// Good — no institution identity
<span>Physics Lab Platform</span>

// Bad — will need to be changed before public merge
<span>ASU PHY 113</span>
```

### Use generic names in any mock or seed data
```typescript
// Good
{ name: 'Demo Student 1', username: 'student1' }

// Bad
{ name: 'Alice Smith', username: 'asmith2024', email: 'asmith2024@asu.edu' }
```

### Never return entire database rows from API endpoints
```typescript
// Good
const row = result.rows[0] as any;
return NextResponse.json({ id: row.id, name: row.name, role: row.role });

// Bad
return NextResponse.json({ user: result.rows[0] });
```

### Gate debug routes behind role checks
```typescript
// Any page under /debug/ should have this at the top:
const session = await getServerSession(authOptions);
if (!session || (session.user as any).role !== 'professor') {
  redirect('/');
}
```

---

## 8. Environment Setup for Deployers

Someone cloning the `public` branch and wanting to run the Graviton application locally or deploy it needs to:

1. **Copy the example env file:**
   ```bash
   cp Graviton/.env.example Graviton/.env.local
   ```

2. **Fill in the required values:**

   | Variable | Required | Where to get it |
   |----------|----------|----------------|
   | `TURSO_DATABASE_URL` | Yes | [Turso dashboard](https://turso.tech) → your database → connection URL |
   | `TURSO_AUTH_TOKEN` | Yes | Turso dashboard → your database → generate token |
   | `NEXTAUTH_SECRET` | Yes | Run `openssl rand -base64 32` in your terminal |
   | `NEXTAUTH_URL` | Yes | Your deployment URL (e.g., `https://your-app.vercel.app`). Use `http://localhost:3000` for local development. |
   | `CANVAS_BASE_URL` | Only if using Canvas integration | Your institution's Canvas URL (e.g., `https://your-school.instructure.com`) |
   | `CANVAS_API_TOKEN` | Only if using Canvas integration | Canvas → Account → Settings → New Access Token |
   | `CANVAS_COURSE_ID` | Only if using Canvas integration | Found in your Canvas course URL |

3. **Initialize the database:**
   ```bash
   # Apply the schema to your Turso database
   # (see grader/database/schema.sql for the schema)
   turso db shell your-database-name < grader/database/schema.sql
   ```

4. **Run the development server:**
   ```bash
   cd Graviton
   npm install
   npm run dev
   ```

5. **For local development without a database**, set `NEXT_PUBLIC_USE_MOCK_AUTH=true` in `.env.local`. This enables the in-memory mock store and bypasses NextAuth entirely. The demo accounts are:

   | Username | Role |
   |----------|------|
   | `student1` | Student (Section A) |
   | `student2` | Student (Section A) |
   | `student3` | Student (Section B) |
   | `ta1` | Teaching Assistant |
   | `prof` | Professor |

   **Never set `NEXT_PUBLIC_USE_MOCK_AUTH=true` in a production deployment.**

---

## 9. Ongoing Security Considerations

These are issues that were noted during the audit but are architectural decisions rather than things that could be fixed with a one-line change. They are recorded here so future contributors understand them.

### Mock authentication is a trust boundary

The `NEXT_PUBLIC_USE_MOCK_AUTH=true` mode completely bypasses NextAuth and replaces it with a cookie-based system where the user identity is stored as a base64-encoded JSON object. Base64 is not encryption. Anyone with access to the browser's developer tools can modify the cookie value and impersonate any role.

This is acceptable in development because the mock data store (`localStorage`) is local to the browser. It is completely unacceptable in production because it would allow any visitor to promote themselves to professor.

The codebase has guards: `NEXT_PUBLIC_USE_MOCK_AUTH` defaults to `false`, and the `.env.example` comments warn against enabling it in production. Contributors should never add logic that makes this mode "safer" for production — the correct solution is to use the real NextAuth authentication path.

### Canvas API token scope

The Canvas integration uses a single API token (`CANVAS_API_TOKEN`) with whatever permissions that token was created with. If the token has broad permissions (which Canvas personal access tokens typically do), a leak of the token grants full course access. Operators should:
- Create a Canvas API token with the minimum required permissions
- Rotate the token periodically
- Store it in a secrets manager rather than a plain `.env` file in production

### Rate limiting is not implemented

The authentication endpoint (`/api/auth/...`), submission endpoint, and user sync endpoint have no server-side rate limiting. An attacker with network access can attempt logins at high speed. For a production deployment, rate limiting should be added either at the infrastructure level (Vercel's built-in rate limiting, Cloudflare, etc.) or in the Next.js middleware.

### Session duration

JWT sessions are set to 24 hours (`maxAge: 24 * 60 * 60`). For a lab tool used on shared computers (e.g., university computer labs), this is long. Consider reducing to 4–8 hours or implementing activity-based session refresh for production deployments.

---

*This document was written as part of commit `9e17536` on the `public` branch. It should be updated whenever the public release process changes or new sensitive patterns are identified.*
