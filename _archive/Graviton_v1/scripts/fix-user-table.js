const oracledb = require('oracledb');
const fs = require('fs');
const path = require('path');

const envPath = path.join(__dirname, '../.env.local');
if (fs.existsSync(envPath)) {
    const envConfig = fs.readFileSync(envPath, 'utf8');
    envConfig.split('\n').forEach(line => {
        if (!line || line.startsWith('#')) return;
        const cleanLine = line.split('#')[0].trim();
        const [key, ...valueParts] = cleanLine.split('=');
        if (key && valueParts.length > 0) process.env[key.trim()] = valueParts.join('=').trim().replace(/^["']|["']$/g, '');
    });
}

async function fixSchema() {
    console.log("🔧 Fixing User Schema...");
    const user = process.env.ORACLE_DB_USER;
    const password = process.env.ORACLE_DB_PASSWORD;
    const connectString = process.env.ORACLE_DB_CONNECT_STRING;
    const walletPath = process.env.TNS_ADMIN;
    
    let connection;
    try {
        connection = await oracledb.getConnection({
            user, password, connectString,
            walletLocation: walletPath,
            walletPassword: process.env.ORACLE_WALLET_PASSWORD
        });

        // Add Column
        try {
            await connection.execute(`ALTER TABLE users ADD (updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)`);
            console.log("✅ Added 'updated_at' column to 'users' table.");
        } catch (e) {
            if (e.message.includes("ORA-01430")) {
                 console.log("✅ Column 'updated_at' already exists.");
            } else {
                 throw e;
            }
        }

    } catch (err) {
        console.error("❌ Schema Fix Failed:", err);
    } finally {
        if (connection) await connection.close();
    }
}

fixSchema();
