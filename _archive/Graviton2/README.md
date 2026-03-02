# Graviton2 - Canvas LMS Integration

Graviton2 is a lab worksheet submission system integrated with Canvas LMS. Students complete interactive lab worksheets, and their responses are automatically saved to Canvas with analytics tracking.

## Features

- 🎨 **Canvas OAuth Authentication** - Seamless single sign-on with Canvas LMS
- 📁 **Canvas File Storage** - Student submissions saved directly to Canvas course files
- 📊 **Analytics Dashboard** - Track attempts, scores, time spent, and attendance
- 🔒 **Role-Based Access** - Different views for students, TAs, and professors
- 💾 **SQLite Database** - Lightweight, file-based storage for local development
- 🚀 **Next.js 16** - Modern React framework with server-side rendering

## Prerequisites

- Node.js 20+ and npm
- Canvas LMS account with instructor/admin access
- Canvas Developer Key (OAuth credentials)
- Canvas API access token

## Setup Instructions

### 1. Canvas Configuration

#### Create a Developer Key (for OAuth)

1. In Canvas, go to **Admin > Developer Keys**
2. Click **+ Developer Key** > **+ API Key**
3. Fill in the details:
   - **Key Name**: Graviton2
   - **Redirect URIs**: `http://localhost:3000/api/auth/callback/canvas` (add production URL later)
   - **Scopes**: Enable the following:
     - `url:GET|/api/v1/users/:user_id`
     - `url:GET|/api/v1/courses`
     - `url:POST|/api/v1/courses/:course_id/files`
     - `url:GET|/api/v1/courses/:course_id/folders`
4. Click **Save**
5. Copy the **Client ID** and generate a **Client Secret**

#### Generate an API Access Token

1. In Canvas, go to **Account > Settings**
2. Scroll to **Approved Integrations**
3. Click **+ New Access Token**
4. Give it a name (e.g., "Graviton2 API")
5. Set expiration (optional)
6. Copy the token immediately (you won't see it again)

### 2. Environment Configuration

1. Copy the example environment file:

   ```bash
   cd /home/subho/Documents/Github/PhysicsGrader/Graviton2
   cp .env.example .env
   ```

2. Edit `.env` and fill in your Canvas credentials:

   ```bash
   # Canvas LMS Configuration
   CANVAS_API_TOKEN=your_canvas_api_token_here
   CANVAS_BASE_URL=https://canvas.institution.edu
   CANVAS_COURSE_ID=12345
   CANVAS_OAUTH_CLIENT_ID=your_oauth_client_id
   CANVAS_OAUTH_CLIENT_SECRET=your_oauth_client_secret

   # NextAuth Configuration
   NEXTAUTH_SECRET=your_nextauth_secret_here
   NEXTAUTH_URL=http://localhost:3000

   # Database Configuration
   DATABASE_PATH=./graviton2.db
   ```

3. Generate a NextAuth secret:
   ```bash
   openssl rand -base64 32
   ```

### 3. Install Dependencies

```bash
cd /home/subho/Documents/Github/PhysicsGrader/Graviton2/web
npm install
```

### 4. Initialize Database

```bash
npm run init-db
# Or manually:
node scripts/init-db.js
```

This will create the SQLite database with the required schema and sample data.

### 5. Start Development Server

```bash
npm run dev
```

Visit [http://localhost:3000](http://localhost:3000) to see the application.

## Database Schema

The system uses SQLite with the following tables:

- **users** - Student, TA, and professor information (synced from Canvas)
- **labs** - Lab worksheet definitions (structure stored as JSON)
- **submissions** - Student lab submissions with Canvas file references
- **submission_sections** - Granular grading data for each worksheet section
- **student_analytics** - Attempt tracking, scores, and time spent
- **attendance** - Lab attendance records

## API Endpoints

### Authentication

- `GET /api/auth/signin` - Canvas OAuth login page
- `GET /api/auth/callback/canvas` - OAuth callback handler

### Submissions

- `GET /api/grade/submission/[labId]/[studentId]` - Get submission status
- `POST /api/grade/submission/[labId]/[studentId]` - Submit/update lab

### Analytics

- `GET /api/data/analytics?studentId=xxx&labId=yyy` - Get student analytics
- `GET /api/data/analytics?labId=xxx&action=stats` - Get lab statistics (instructors)
- `GET /api/data/analytics?labId=xxx&action=leaderboard` - Get leaderboard (instructors)

### Attendance

- `POST /api/data/attendance` - Record attendance
- `GET /api/data/attendance?studentId=xxx` - Get attendance records

## Canvas Folder Structure

Student submissions are organized in Canvas as:

```
/Graviton_Submissions/
  /student_{canvas_user_id}/
    /lab_{lab_id}/
      submission_2026-01-08T15-30-00.json
      submission_2026-01-08T16-45-00.json
```

Each submission is saved as a JSON file containing the student's answers and metadata.

## Development Workflow

1. **Create Lab Worksheets** - Define lab structure in the database
2. **Students Login** - Authenticate via Canvas OAuth
3. **Complete Worksheets** - Interactive forms with validation
4. **Submit Answers** - Saved to SQLite and uploaded to Canvas
5. **Track Analytics** - View attempts, scores, and time spent
6. **Instructor Review** - Access all submissions via Canvas or Graviton2

## Differences from Original Graviton

| Feature         | Graviton (Original)   | Graviton2 (Canvas)       |
| --------------- | --------------------- | ------------------------ |
| Authentication  | Oracle Cloud Identity | Canvas OAuth             |
| Database        | Oracle ATP            | SQLite                   |
| File Storage    | Oracle Cloud Storage  | Canvas Files API         |
| User Management | Manual provisioning   | Auto-sync from Canvas    |
| Analytics       | Basic tracking        | Enhanced with attendance |

## Troubleshooting

### Canvas OAuth not working

- Verify redirect URI matches exactly (including protocol and port)
- Check that the Developer Key is enabled in Canvas
- Ensure Client ID and Secret are correct in `.env`

### File upload fails

- Verify Canvas API token has the required permissions
- Check that `CANVAS_COURSE_ID` is correct
- Ensure the Canvas API token hasn't expired

### Database errors

- Make sure database is initialized: `npm run init-db`
- Check file permissions on `graviton2.db`
- Verify SQLite is installed (comes with `better-sqlite3`)

## Production Deployment

1. Update `.env` with production values:

   - Set `NODE_ENV=production`
   - Use production Canvas URL
   - Update `NEXTAUTH_URL` to your domain
   - Add production redirect URI to Canvas Developer Key

2. Build the application:

   ```bash
   npm run build
   ```

3. Start production server:

   ```bash
   npm start
   ```

4. Consider using PostgreSQL instead of SQLite for production:
   - Update `DATABASE_TYPE=postgresql` in `.env`
   - Provide `DATABASE_URL` connection string
   - Modify `lib/db.ts` to use `pg` instead of `better-sqlite3`

## License

Same as original Graviton project.

## Support

For issues or questions, please contact the development team or file an issue in the repository.


<!-- The current codebase is an web app which is made to accept submission for students and now I want to process the
  submission by students and grade it through LLM. The LLM will be running locally at http://localhost:4141/ and use gpt-5
  mini model to evaluate the responses. You have to get the responses from the TURSO cloud evaluate it and provide score
  for each section. If needed create a new table in the Turso to record your marks distribution and if it is not full
  score provide comments. Can you try it out with the first lab. The worksheet is at Graviton2/Worksheet/
  Lab_1_Measurements of a Table - Worksheet.docx and manual is Graviton2/Worksheet/Lab Manual Measurements of a Table.pdf.
  I created a rubrics at Graviton2/Submission/MeasurementOfTable/main.yaml, if needed you may change it. Now divide each
  section generate a prompt with question and student's response something like
 
  [Pasted Content 2191 chars]
 
  Get the grade and comment from grader and store it and post everything to the TURSO database. -->