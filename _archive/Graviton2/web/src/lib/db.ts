import { createClient } from '@libsql/client';
import dotenv from 'dotenv';

// Load environment variables if not already loaded (useful for scripts)
dotenv.config();

const url = process.env.TURSO_DATABASE_URL || 'file:local-dev.db';
const authToken = process.env.TURSO_AUTH_TOKEN;

console.log(`[DB] Connecting to database at ${url}`);

export const db = createClient({
  url,
  authToken,
});

/**
 * Helper function to generate UUID (for primary keys)
 */
export function generateUUID(): string {
  return crypto.randomUUID();
}
