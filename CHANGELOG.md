# Changelog

All notable changes to the PhysicsGrader project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

---

## [0.4.0] — 2026-05-06

### Added
- **ASU Compliance Documentation** (`docs/ASU_COMPLIANCE.md`) — comprehensive documentation addressing ASU Data Classification Standard, encryption requirements, access controls, MFA, AI data controls, privacy impact assessment, and security scanning requirements
- **Security policy framework** — documented security controls, data handling procedures, and vulnerability management process
- **Data classification labels** — all data categories classified according to ASU Data Classification Standard (Public, Sensitive, Highly Sensitive)
- **Privacy by Design review** — documented PIA findings and mitigations for student data processing
- **AI system controls** — documented requirements for LLM usage with Sensitive/Highly Sensitive Data
- **Updated README.md** — comprehensive public-facing documentation with data classification table, security reporting, and quick-start guide
- **CHANGELOG.md** — this file

### Changed
- **Full sanitization of public branch** — removed all institution-specific identifiers:
  - Replaced real Canvas course IDs (`250811`, `237060`) with `YOUR_COURSE_ID` placeholders
  - Replaced real Canvas assignment IDs (`7113334`, `6672326-6672344`) with `YOUR_ASSIGNMENT_ID` placeholders
  - Replaced real Canvas question IDs (`27129425-27129427`, `27129365-27129383`) with `100001-100003` placeholders
  - Replaced institutional Canvas URL (`canvas.asu.edu`) with `your-institution.instructure.com`
  - Removed local filesystem paths containing usernames (`/home/nav/...`)
  - Replaced course number references (`PHY 113`) with generic equivalents (`Physics 101`)
- **Merged main into public** — incorporated latest features from main branch (generic grade-lab.js, watch-and-grade.js, migration 002, CLAUDE.md)

### Security
- Removed all hardcoded API tokens, default credentials, and guest backdoor accounts (previously done in v0.3.0)
- API responses sanitized to exclude raw database rows and internal error details (previously done in v0.3.0)
- File upload validation (MIME type allowlist, size cap, filename sanitization) (previously done in v0.3.0)
- Debug surface removal (debug page redirects, middleware coverage expanded) (previously done in v0.3.0)
- Mock data anonymized (Demo Student 1/2/3, Demo TA, Demo Professor) (previously done in v0.3.0)
- Infrastructure leak remediation (DB URL logging removed, OCI IDs removed) (previously done in v0.3.0)

---

## [0.3.0] — 2025-05-01

### Added
- **PUBLIC_RELEASE.md** — detailed sanitization guide documenting every change made for public release, merge workflow, and pre-merge checklist
- **Graviton/.env.example** — well-documented environment variable template with safe placeholder values
- **Admin lab editor** — comprehensive lab authoring UI with YAML import/export, versioning, and preview
- **Admin API routes** — publish, import-yaml, export-yaml, history, rollback, syllabus, assets, draft
- **Canvas integration library** (`canvasApi.ts`) — REST API integration for file upload and grade posting
- **Mock authentication system** — development-only bypass for local testing
- **Site-wide redesign** — updated UI across all pages (home, student, TA, professor, info, how-it-works)

### Changed
- **Major codebase restructuring** — renamed `Course/` to `courses/`, `Spring/` to `HookesLaw/`, `Sound/` to `SpeedOfSound/`, `MeasurementOfTable/` to `MeasurementsOfATable/`
- **Python grader refactored** — `setup1.py` → `setup_course.py`, `grade2.py` → `grade_course.py`, `post3.py` → `post_course_grades.py`, `generateReport.py` → `generate_postlab_report.py`
- **Added `run_course_pipeline.py`** — end-to-end orchestration script
- **Added experimental_report_grader/** — new course module for PDF-based lab report grading with section segmentation

### Security
- **Guest backdoor removed** — eliminated hardcoded `guest`/`guest` authentication bypass from `authOptions.ts`, `AuthContext.tsx`, `page.tsx`, and `submissionService.ts`
- **Institution identity removed** — replaced all "ASU", "Arizona State University", "PHY 113" references with generic text
- **Developer email removed** — removed `sroy85@asu.edu` from Footer and info page
- **API responses sanitized** — replaced `SELECT *` with explicit column lists, removed `details: error.message` from 500 responses, removed `previousData` from sync endpoint
- **File upload security** — added MIME type allowlists, 50 MB size caps, filename sanitization for syllabus and asset uploads
- **Debug surface reduced** — replaced `/debug/user-sync` page with redirect, added `/debug/:path*` to middleware matcher
- **Mock data anonymized** — replaced human-like mock names with `Demo Student 1/2/3`, removed `ociId` fields
- **Infrastructure leaks fixed** — removed DB URL console.log, removed `store.ts.bak` backup file

### Removed
- **`_archive/` content** — deleted legacy Graviton_v1, Graviton2, OnlineSubmission, and Course_original directories
- **Legacy scripts** — removed `apply-security.js`, `check-errors.js`, `create-app-user.js`, `debug-jit.js`, `debug-submit.js`, `extract_pdf_text.js`, `fix-grants.js`, `fix-id-mismatch.js`, `fix-user-table.js`, `inspect_pdf.js`, `test-db.js`, `test-jit.js`
- **Legacy Python files** — removed `original/grade_submissions.py`, `original/process_lab_manual.py`, `original/process_submissions.py`, `import_postlab_csv.py`, `migrate_postlab_grades.py`, `debug_regex.py`
- **Real lab PDFs and worksheets** — removed from tracking (lab manual PDFs, worksheet DOCX files)

---

## [0.2.0] — 2025-03-15

### Added
- **Automated LLM grading for lab submissions** — Node.js scripts for grading lab worksheets via LLM API
- **Database schema for grading** — `submission_sections` and `grading_runs` tables for per-section scoring and audit trail
- **Canvas integration** — user sync, submission upload, grade posting
- **Whiteboard field** — Excalidraw-based free-hand diagram component
- **Math toolbar** — equation input helper with symbol expansion
- **Academic integrity hook** — blocks paste, copy, devtools in student browser

### Changed
- **Authentication upgrade** — added password-based auth with bcrypt hashing (migrated from Canvas-only OAuth)
- **Submission service** — local backup + server sync with attempt counting

---

## [0.1.0] — 2025-01-20

### Added
- Initial project structure with three services: `grader/`, `Graviton/`, `rubrics/`
- Python CLI grading pipeline (OCR + LLM + Canvas posting)
- Next.js web app skeleton with student worksheet UI
- Shared YAML rubric definitions for 10 physics labs
- Oracle Cloud Infrastructure (OCI) backend (later removed)
- Basic Canvas OAuth integration
