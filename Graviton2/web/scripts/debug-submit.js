const oracledb = require('oracledb');
const fs = require('fs');
const path = require('path');

// Manually parse .env.local
const envPath = path.join(__dirname, '../.env.local');
if (fs.existsSync(envPath)) {
    const envConfig = fs.readFileSync(envPath, 'utf8');
    envConfig.split('\n').forEach(line => {
        if (!line || line.startsWith('#')) return;
        const [key, ...valueParts] = line.split('#')[0].trim().split('=');
        if (key) process.env[key.trim()] = valueParts.join('=').trim().replace(/^["']|["']$/g, '');
    });
}

async function debugSubmit() {
    console.log("🐞 Debugging Submission Error...");
    const user = process.env.ORACLE_DB_USER; 
    const schema = process.env.ORACLE_DB_SCHEMA || 'ADMIN';
    console.log(`   User: ${user}`);
    console.log(`   Target Schema: ${schema}`);

    let connection;
    try {
        // Create pool logic similar to db.ts
        const pool = await oracledb.createPool({
            user: user,
            password: process.env.ORACLE_DB_PASSWORD,
            connectString: process.env.ORACLE_DB_CONNECT_STRING,
            walletLocation: process.env.TNS_ADMIN,
            walletPassword: process.env.ORACLE_WALLET_PASSWORD,
            sessionCallback: async (conn) => {
                // Mimic the schema switch
               // console.log("   Switching schema in callback...");
                await conn.execute(`ALTER SESSION SET CURRENT_SCHEMA = ${schema}`);
            }
        });
        
        connection = await pool.getConnection();
        console.log("   ✅ Connected & Schema Switched (theoretically)");

        // 1. Verify Schema Switch
        const schemaRes = await connection.execute("SELECT SYS_CONTEXT('USERENV', 'CURRENT_SCHEMA') FROM DUAL");
        console.log(`   Current Schema is: ${schemaRes.rows[0][0]}`);

        // 2. Try the failing SELECT
        console.log("   Attempting SELECT on 'submissions'...");
        const sql = `SELECT count(*) FROM submissions`;
        // If schema switch failed, this will default to GRAVITON_APP.submissions -> ORA-00942
        await connection.execute(sql);
        console.log("   ✅ SELECT Success");

        // 3. Try INSERT/MERGE (write permission test)
        console.log("   Attempting Write Test...");
        // Just verify we can see the table logic
        
    } catch (err) {
        console.error("❌ Submit Debug Failed:", err.message);
    } finally {
        if (connection) await connection.close();
    }
}

debugSubmit();
