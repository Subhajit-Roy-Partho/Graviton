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

async function testJIT() {
    console.log("🧪 Testing Stored Procedure 'sync_oci_user'...");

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

        console.log("Connected. Calling Procedure...");
        
        const testOciId = "jit_test_user_01";
        const testName = "JIT Test User";
        const testRole = "student";
        const testUsername = "jit_test";

        await connection.execute(
            `BEGIN
               sync_oci_user(:oci_id, :username, :name, :role);
             END;`,
            {
                oci_id: testOciId,
                username: testUsername,
                name: testName,
                role: testRole
            },
            { autoCommit: true }
        );
        
        console.log("✅ Procedure executed successfully.");

        // Verify insertion
        const result = await connection.execute(
            `SELECT * FROM users WHERE oci_id = :oid`,
            [testOciId]
        );

        if (result.rows.length > 0) {
            console.log("✅ Verified: User found in DB.");
            console.log(result.rows[0]);
        } else {
            console.error("❌ Failed: User NOT found in DB after procedure call.");
        }

    } catch (err) {
        console.error("❌ Procedure execution failed:", err);
    } finally {
        if (connection) await connection.close();
    }
}

testJIT();
