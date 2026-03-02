/**
 * Script to generate random passwords for all users and update the database
 * This script will:
 * 1. Generate random secure passwords for all existing users
 * 2. Hash the passwords using bcrypt
 * 3. Update the database with hashed passwords
 * 4. Export plaintext passwords to CSV for distribution
 */

const { createClient } = require('@libsql/client');
const bcrypt = require('bcryptjs');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
require('dotenv').config();

const SALT_ROUNDS = 12;

// Default test user credentials
const DEFAULT_CREDENTIALS = {
  test_user: { username: 'test_user', password: 'TestPassword123!' },
  ta1: { username: 'ta1', password: 'TAPassword123!' }
};

/**
 * Generate a random secure password
 * @param {number} length - Password length (default: 16)
 * @returns {string} Random password
 */
function generatePassword(length = 16) {
  const charset = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*';
  let password = '';
  
  // Ensure at least one of each type
  password += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[Math.floor(Math.random() * 26)];
  password += 'abcdefghijklmnopqrstuvwxyz'[Math.floor(Math.random() * 26)];
  password += '0123456789'[Math.floor(Math.random() * 10)];
  password += '!@#$%^&*'[Math.floor(Math.random() * 8)];
  
  // Fill the rest
  for (let i = password.length; i < length; i++) {
    password += charset[Math.floor(Math.random() * charset.length)];
  }
  
  // Shuffle the password
  return password.split('').sort(() => Math.random() - 0.5).join('');
}

/**
 * Hash a password using bcrypt
 * @param {string} password - Plaintext password
 * @returns {Promise<string>} Hashed password
 */
async function hashPassword(password) {
  return bcrypt.hash(password, SALT_ROUNDS);
}

/**
 * Main function to generate passwords and update database
 */
async function main() {
  const isDryRun = process.argv.includes('--dry-run');
  
  console.log('🔐 Password Generation Script');
  console.log('==============================');
  console.log(`Mode: ${isDryRun ? 'DRY RUN (no changes)' : 'LIVE (will update database)'}`);
  console.log('');

  // Initialize database client
  const db = createClient({
    url: process.env.TURSO_DATABASE_URL || 'file:local-dev.db',
    authToken: process.env.TURSO_AUTH_TOKEN
  });

  try {
    // Fetch all users from database
    const result = await db.execute('SELECT id, username, name, role FROM users');
    const users = result.rows;

    console.log(`📋 Found ${users.length} users in database\n`);

    const passwordList = [];
    const updatePromises = [];

    for (const user of users) {
      let password;
      
      // Use default credentials for specific users
      if (DEFAULT_CREDENTIALS[user.username]) {
        password = DEFAULT_CREDENTIALS[user.username].password;
        console.log(`👤 ${user.username} (${user.role}): Using default password`);
      } else {
        password = generatePassword();
        console.log(`👤 ${user.username} (${user.role}): Generated random password`);
      }

      const passwordHash = await hashPassword(password);

      passwordList.push({
        id: user.id,
        username: user.username,
        name: user.name,
        role: user.role,
        password: password
      });

      if (!isDryRun) {
        updatePromises.push(
          db.execute({
            sql: 'UPDATE users SET password_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
            args: [passwordHash, user.id]
          })
        );
      }
    }

    // Execute all updates
    if (!isDryRun) {
      console.log('\n⏳ Updating database...');
      await Promise.all(updatePromises);
      console.log('✅ Database updated successfully\n');
    } else {
      console.log('\n⚠️  Dry run - no database changes made\n');
    }

    // Export to CSV
    const csvPath = path.join(__dirname, 'passwords.csv');
    const csvContent = [
      'ID,Username,Name,Role,Password',
      ...passwordList.map(u => `${u.id},"${u.username}","${u.name}",${u.role},"${u.password}"`)
    ].join('\n');

    fs.writeFileSync(csvPath, csvContent);
    console.log(`📄 Password list exported to: ${csvPath}`);
    console.log('');
    console.log('⚠️  IMPORTANT: This file contains plaintext passwords!');
    console.log('   - Distribute securely to users');
    console.log('   - Delete after distribution');
    console.log('   - Add to .gitignore to prevent accidental commits');
    console.log('');

    // Display test credentials
    console.log('🔑 Test User Credentials:');
    console.log('========================');
    const testUsers = passwordList.filter(u => DEFAULT_CREDENTIALS[u.username]);
    testUsers.forEach(u => {
      console.log(`Username: ${u.username}`);
      console.log(`Password: ${u.password}`);
      console.log('');
    });

  } catch (error) {
    console.error('❌ Error:', error.message);
    console.error(error);
    process.exit(1);
  } finally {
    db.close();
  }
}

// Run the script
if (require.main === module) {
  main();
}

module.exports = { generatePassword, hashPassword };
