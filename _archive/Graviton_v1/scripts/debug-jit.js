const oracledb = require('oracledb');
const fs = require('fs');
const path = require('path');

// Parse .env.local
const envPath = path.join(__dirname, '../.env.local');
if (fs.existsSync(envPath)) {
    const envConfig = fs.readFileSync(envPath, 'utf8');
    envConfig.split('\n').forEach(line => {
        if (!line || line.startsWith('#')) return;
        const [key, ...valueParts] = line.split('#')[0].trim().split('=');
        if (key) process.env[key.trim()] = valueParts.join('=').trim().replace(/^["']|["']$/g, '');
    });
}

async function debugJIT() {
    console.log("🐞 Debugging JIT Hang...");

    const user = process.env.ORACLE_DB_USER; // Should be graviton_app
    const password = process.env.ORACLE_DB_PASSWORD;
    const connectString = process.env.ORACLE_DB_CONNECT_STRING;
    const walletPath = process.env.TNS_ADMIN;
    const schema = process.env.ORACLE_DB_SCHEMA || 'ADMIN';

    console.log(`   User: ${user}`);
    console.log(`   Schema Target: ${schema}`);

    let connection;
    try {
        console.log("1. Connecting...");
        connection = await oracledb.getConnection({
            user, password, connectString,
            walletLocation: walletPath,
            walletPassword: process.env.ORACLE_WALLET_PASSWORD
        });
        console.log("   ✅ Connected.");

        // Mimic db.ts sessionCallback
        if (schema) {
            console.log(`2. Switching Schema to ${schema}...`);
            await connection.execute(`ALTER SESSION SET CURRENT_SCHEMA = ${schema}`);
            console.log("   ✅ Schema Switched.");
        }

        // Mimic authOptions.ts call
        console.log("3. Calling Stored Procedure (ADMIN.sync_oci_user)...");
        const start = Date.now();
        
        await connection.execute(
            `BEGIN
               ${schema}.sync_oci_user(:oci_id, :username, :name, :role);
             END;`,
            {
                oci_id: 'debug_hang_user',
                username: 'debug_hang',
                name: 'Debug Hang User',
                role: 'student'
            },
            { autoCommit: true }
        );
        const duration = Date.now() - start;
        console.log(`   ✅ Procedure Executed in ${duration}ms`);

    } catch (err) {
        console.error("\n❌ ERROR:", err);
    } finally {
        if (connection) await connection.close();
    }
}

debugJIT();
