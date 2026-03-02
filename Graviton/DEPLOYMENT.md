# Gaviton2 Vercel Deployment Guide

This guide ensures a smooth deployment of Graviton2 to Vercel with the new password-based authentication and Turso database.

## 1. Prerequisites

- **GitHub Repository**: Ensure your latest code is pushed to GitHub.
- **Vercel Account**: Linked to your GitHub account.
- **Turso Database**: Your database is already hosted on Turso (verified).

## 2. Vercel Project Setup

1.  Go to the [Vercel Dashboard](https://vercel.com/dashboard).
2.  Click **"Add New..."** -> **"Project"**.
3.  Import your `Graviton2` repository.
4.  **Framework Preset**: Vercel should auto-detect `Next.js`.
5.  **Root Directory**: Click "Edit" and select `web` (since your Next.js app is in the `web` folder).

## 3. Environment Variables (Critical)

You MUST add the following variables in the **"Environment Variables"** section of the Vercel project settings. Copy these values from your local `.env` file or the secure `passwords.csv` / generated secrets.

| Variable Name | Value / Description |
| :--- | :--- |
| `TURSO_DATABASE_URL` | `libsql://...` (Copy from your `.env`) |
| `TURSO_AUTH_TOKEN` | `...` (Copy from your `.env`) |
| `NEXTAUTH_SECRET` | `...` (Copy strictly from `.env`. Must be long and random) |
| `NEXTAUTH_URL` | The URL of your Vercel deployment (e.g., `https://graviton2.vercel.app`) - **Important**: Once deployed, update this if the URL changes. |
| `CANVAS_BASE_URL` | `https://canvas.asu.edu` |
| `CANVAS_API_TOKEN` | Your Canvas API Token |
| `CANVAS_COURSE_ID` | `250811` |

> **Note**: `DATABASE_PATH` and `DATABASE_TYPE` are not needed for this deployment.

## 4. Build Settings

- **Build Command**: `next build` (Default)
- **Output Directory**: `.next` (Default)
- **Install Command**: `npm install` (Default)

## 5. Deployment

1.  Click **"Deploy"**.
2.  Wait for the build to complete.

## 6. Post-Deployment Verification

1.  Visit your Vercel URL (e.g., `https://graviton2.vercel.app`).
2.  **Test Login**:
    - Use `student1` / (password from `passwords.csv`)
    - Or use `guest` / `guest`
3.  **Test Database**:
    - If guest login works, check invalid credentials to ensure DB connection is active.
    - If you get "Database connection failed", verify `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`.

## Troubleshooting

- **500 Error on Login**: Usually indicates `NEXTAUTH_SECRET` is missing or `TURSO_DATABASE_URL` is incorrect.
- **"Table not found"**: Ensure your Turso database synced correctly (it should be, we verified it).
- **Build Fails on `better-sqlite3`**: If Vercel complains about this dependency, it usually ignores it for Edge functions if you use `@libsql/client` with `libsql://` URL (HTTP mode). If it persists, ensure you are not importing `better-sqlite3` directly in your application code.
