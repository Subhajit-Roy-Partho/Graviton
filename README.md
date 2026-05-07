# PhysicsGrader — Physics Lab Grading System

Automated, LLM-powered grading system for physics lab courses. Integrates with Canvas LMS for grade posting and student management. All data in this repository is **synthetic/mock** — no real student PII, institutional credentials, or production secrets are included.

## Repository Structure

This monorepo contains **3 independent projects** plus shared documentation:

```
PhysicsGrader/
├── Graviton/     ← Next.js student worksheet web app + admin UI
├── grader/       ← Python CLI grading pipeline (OCR + LLM)
├── rubrics/      ← Shared YAML rubric definitions
├── docs/         ← System documentation + compliance docs
├── _archive/     ← Legacy code (not part of active development)
├── .env.example  ← Template for all required environment variables
└── PUBLIC_RELEASE.md ← Sanitization guide and public branch workflow
```

### [`Graviton/`](Graviton/) — Web Application

**Next.js 16 + React 19** — Students complete interactive lab worksheets in the browser with math input, free-hand diagrams (Excalidraw), and auto-save. TAs and professors review and grade submissions. LLM grading is triggered via server-side scripts after submission deadlines.

| Feature | Details |
|---------|---------|
| Authentication | NextAuth.js Credentials Provider with bcrypt password hashing |
| Database | Turso (libSQL) in production, local SQLite in dev |
| Canvas Integration | OAuth + REST API for user sync, file upload, grade posting |
| Roles | Student, TA, Professor — route protection in middleware |
| Mock Mode | `NEXT_PUBLIC_USE_MOCK_AUTH=true` enables localStorage-based auth for local dev only |

```bash
cd Graviton
cp .env.example .env.local   # Fill in required values
npm install && npm run dev    # http://localhost:3000
```

**Sample data**: The schema includes synthetic demo users (`Demo Student 1/2/3`, `Demo TA`, `Demo Professor`) and 10 lab rubric definitions.

### [`grader/`](grader/) — Python CLI Pipeline

**Python 3.9+** — Three-step command-line pipeline that sets up a local SQLite database, grades lab submissions via OCR + LLM, and posts scores to Canvas.

```bash
cd grader
pip install -r requirements.txt
python setup_course.py --input "courses/NewtonLaws"
python grade_course.py --input "courses/NewtonLaws"
python post_course_grades.py --input "courses/NewtonLaws"
```

### [`rubrics/`](rubrics/) — Shared YAML Rubrics

Lab rubrics defining grading criteria, point values, and answer field mappings. Consumed by both Graviton and the Python grader.

**10 sample rubrics included**: MeasurementsOfATable, LinearMotion, ConservationMomentum, NewtonLaws, Pendulum, Projectile, HookesLaw, SpeedOfSound, ArchimedesPrinciple, Waves.

```yaml
grading:
  rubric:
    theory_concepts:
      title: "Theory and Concepts"
      points: 2
      keys: [obj_concepts]
      description: "1 pt for lab goal, 1 pt for statistical idea"
```

## Data Classification & Security

This project handles student data in production. See [`docs/ASU_COMPLIANCE.md`](docs/ASU_COMPLIANCE.md) for the full compliance documentation covering:

- **ASU Data Classification Standard** alignment (Public, Sensitive, Highly Sensitive)
- **Encryption at rest and in transit** for all sensitive data stores
- **Access control** via role-based authentication (RBAC)
- **MFA** requirement for production deployments
- **AI data controls** — Sensitive/Highly Sensitive Data may only be used in approved systems
- **Privacy Impact Assessment** documentation
- **Security scanning** requirements before production launch

### Sensitive Data Handling

| Data Category | Classification | Storage | Controls |
|--------------|---------------|---------|----------|
| Student names, IDs, emails | Sensitive | Turso (encrypted at rest) | RBAC, MFA, API-only access |
| Student grades, submissions | Sensitive | Turso (encrypted at rest) | RBAC, role-scoped queries |
| Canvas API tokens, DB credentials | Highly Sensitive | Environment variables only | Never committed, secrets manager in prod |
| LLM grading prompts/responses | Sensitive | Ephemeral (not persisted by LLM) | Approved LLM endpoint only |
| Lab rubrics, course structure | Public | YAML files in repo | No controls needed |

### What Is NOT in This Repository

This public branch has been sanitized of all institution-specific identifiers:
- No real Canvas course IDs, assignment IDs, or question IDs
- No real email addresses or student PII
- No API tokens, passwords, or connection strings
- No institution names or course numbers
- No system file paths with usernames

See [`PUBLIC_RELEASE.md`](PUBLIC_RELEASE.md) for the complete sanitization audit.

## Quick Start

### Prerequisites

- Node.js 20+ (Graviton)
- Python 3.9+ (grader)
- A Turso account or local SQLite
- Canvas LMS account with API token (for grade posting)

### 1. Environment Setup

```bash
# Copy the root-level template
cp .env.example .env
# Edit .env with your institution's values
```

Or for Graviton specifically:

```bash
cp Graviton/.env.example Graviton/.env.local
# Fill in TURSO_DATABASE_URL, NEXTAUTH_SECRET, CANVAS_* values
```

### 2. Initialize Database

```bash
cd Graviton
node scripts/init-db.js          # Local SQLite
node scripts/deploy-db.js        # Turso (production)
node scripts/seed-users.js       # Add demo users
node scripts/seed-labs.js        # Add lab definitions
```

### 3. Run the Application

```bash
cd Graviton
npm install
npm run dev                      # http://localhost:3000
```

### 4. Grade Submissions

```bash
# Node.js grading (Graviton workflow)
npm run grade:lab1               # Grade first submission for lab 1
npm run grade:lab1:all           # Grade all lab 1 submissions

# Python grading (standalone pipeline)
cd grader
python grade_course.py --input "courses/NewtonLaws"
```

### 5. Post Grades to Canvas

```bash
npm run canvas:post-grades       # Graviton workflow
# or
cd grader && python post_course_grades.py --input "courses/NewtonLaws"
```

## Splitting Into Separate Repos

Each top-level directory is self-contained. To split:

1. Copy `grader/`, `Graviton/`, or `rubrics/` to a new repo
2. In `Graviton/`, either:
   - Set `RUBRICS_PATH=/path/to/rubrics` env var, or
   - Add `rubrics/` as a git submodule
3. No other cross-references exist

## Security Reporting

If you discover a security vulnerability, please report it responsibly by opening an issue with the `security` label. Do not publicly disclose vulnerabilities before they have been addressed.

## License

This project is released for educational and research purposes. See individual subdirectories for specific license information.
