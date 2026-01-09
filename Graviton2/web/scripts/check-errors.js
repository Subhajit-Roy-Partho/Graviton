const oracledb = require('oracledb');
const fs = require('fs');
const path = require('path');

// Manually parse .env.local
const envPath = path.join(__dirname, '../.env.local');
if (fs.existsSync(envPath)) {
    const envConfig = fs.readFileSync(envPath, 'utf8');
    envConfig.split('\n').forEach(line => {
        if (!line || line.startsWith('#')) return;
        const cleanLine = line.split('#')[0].trim();
        const [key, ...valueParts] = cleanLine.split('=');
        if (key && valueParts.length > 0) {
            process.env[key.trim()] = valueParts.join('=').trim().replace(/^["']|["']$/g, '');
        }
    });
}

async function checkErrors() {
    console.log("🔍 Checking Compilation Errors...");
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

        const result = await connection.execute(
            `SELECT line, text FROM user_errors WHERE name = 'SYNC_OCI_USER' ORDER BY line`
        );

        if (result.rows.length === 0) {
            console.log("✅ No compilation errors found (Subject is valid?)");
        } else {
            console.error("❌ Compilation Errors Detected:");
            result.rows.forEach(row => {
                console.error(`Line ${row[0]}: ${row[1]}`);
            });
        }

    } catch (err) {
        console.error("❌ Failed:", err);
    } finally {
        if (connection) await connection.close();
    }
}

checkErrors();
