const oracledb = require('oracledb');
const fs = require('fs');
const path = require('path');

// Helper to parse env but we'll use ADMIN explicitly
const envPath = path.join(__dirname, '../.env.local');
let walletPath = '';
let walletPassword = '';
let connectString = '';

if (fs.existsSync(envPath)) {
    const envConfig = fs.readFileSync(envPath, 'utf8');
    envConfig.split('\n').forEach(line => {
        if (!line || line.startsWith('#')) return;
        const [key, ...valueParts] = line.split('#')[0].trim().split('=');
        if (key) {
            const val = valueParts.join('=').trim().replace(/^["']|["']$/g, '');
            if (key.trim() === 'TNS_ADMIN') walletPath = val;
            if (key.trim() === 'ORACLE_WALLET_PASSWORD') walletPassword = val;
            if (key.trim() === 'ORACLE_DB_CONNECT_STRING') connectString = val;
        }
    });
}

// CRITICAL: Set TNS_ADMIN so oracledb can find tnsnames.ora
if (walletPath) {
    process.env.TNS_ADMIN = walletPath;
}

async function fixGrants() {
    console.log("🛡️ Fixing Permissions for 'student_app_role'...");
    console.log(`   Wallet Path: ${walletPath}`);
    console.log(`   Connect String: ${connectString}`);

    // We must use ADMIN to grant permissions
    const adminUser = 'ADMIN';
    const adminPass = '8Bu2UVuTmnPyk4d'; 

    let connection;
    try {
        console.log("   Connecting as ADMIN...");
        connection = await oracledb.getConnection({
            user: adminUser,
            password: adminPass,
            connectString: connectString,
            walletLocation: walletPath,
            walletPassword: walletPassword
        });

        // Grant access to tables needed by the app
        const statements = [
            `GRANT SELECT, INSERT, UPDATE, DELETE ON submissions TO student_app_role`,
            `GRANT SELECT ON labs TO student_app_role`,
            // Users table: Read only (Write is via SP)
            `GRANT SELECT ON users TO student_app_role`,
            // Stored Procedure Execute
            `GRANT EXECUTE ON sync_oci_user TO student_app_role` 
        ];

        for (const sql of statements) {
            console.log(`\nExecuting: ${sql}`);
            try {
                await connection.execute(sql);
                console.log("   ✅ Success");
            } catch (err) {
                console.warn(`   ⚠️ Error: ${err.message}`);
            }
        }
        
        console.log("\n✅ Permissions updated! 'graviton_app' should now be able to submit.");

    } catch (err) {
        console.error("❌ Failed to connect/grant:", err);
    } finally {
        if (connection) await connection.close();
    }
}

fixGrants();
