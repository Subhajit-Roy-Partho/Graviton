-- Migration script to add password_hash column to existing users table
-- Run this on existing databases to add password authentication support

-- Add password_hash column to users table
ALTER TABLE users ADD COLUMN password_hash TEXT;

-- Optional: Create index on username for faster lookups (if not already unique)
-- The UNIQUE constraint on username already provides an index in SQLite
