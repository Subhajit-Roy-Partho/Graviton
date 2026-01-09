const oracledb = require('oracledb');
const fs = require('fs');
const path = require('path');

// Manually parse .env.local because we are running outside Next.js
const envPath = path.join(__dirname, '../.env.local');
if (fs.existsSync(envPath)) {
    const envConfig = fs.readFileSync(envPath, 'utf8');
    envConfig.split('\n').forEach(line => {
        // Skip comments and empty lines
        if (!line || line.startsWith('#')) return;
        
        // Remove inline comments
        const cleanLine = line.split('#')[0].trim();
        
        const [key, ...valueParts] = cleanLine.split('=');
        if (key && valueParts.length > 0) {
            const value = valueParts.join('=').trim().replace(/^["']|["']$/g, '');
            process.env[key.trim()] = value;
        }
    });
}

async function testConnection() {
    console.log("1. Reading Config...");
    const user = process.env.ORACLE_DB_USER;
    const password = process.env.ORACLE_DB_PASSWORD;
    const connectString = process.env.ORACLE_DB_CONNECT_STRING;
    const walletPath = process.env.TNS_ADMIN;

    console.log(`   User: ${user}`);
    console.log(`   Connect String: ${connectString}`);
    console.log(`   Wallet Path: ${walletPath}`);
    console.log(`   Wallet Password: ${process.env.ORACLE_WALLET_PASSWORD ? '******' : 'NOT SET'}`);

    if (walletPath) {
        if (!fs.existsSync(walletPath)) {
            console.error(`❌ ERROR: Wallet directory not found at: ${walletPath}`);
        } else {
             const cwallet = path.join(walletPath, 'cwallet.sso');
             if (fs.existsSync(cwallet)) {
                 console.log("   ✅ found cwallet.sso");
             } else {
                 console.error("   ❌ MISSING cwallet.sso - Mandatory for mTLS!");
             }
             const sqlnet = path.join(walletPath, 'sqlnet.ora');
             if (fs.existsSync(sqlnet)) {
                 console.log("   ✅ found sqlnet.ora");
             } else {
                 console.error("   ⚠️ MISSING sqlnet.ora - Might be needed for directory lookup");
             }
        }
    }

    if (!user || !password || !connectString) {
        console.error("❌ Missing environment variables!");
        return;
    }

    try {
        console.log("\n2. Connecting to Oracle DB...");
        const connection = await oracledb.getConnection({
            user,
            password,
            connectString,
            walletLocation: walletPath,
            walletPassword: process.env.ORACLE_WALLET_PASSWORD,
            currentSchema: process.env.ORACLE_DB_SCHEMA || process.env.ORACLE_DB_USER
        });
        console.log("✅ Connection Successful!");

        // Verify Current User
        const userResult = await connection.execute("SELECT USER FROM DUAL");
        console.log(`   Logged in as: ${userResult.rows[0][0]}`);

        // Verify Access to ADMIN table (via Role/Schema)
        try {
            await connection.execute("SELECT count(*) FROM ADMIN.users");
            console.log("   ✅ Can read ADMIN.users");
        } catch(e) {
            console.log("   ❌ Cannot read ADMIN.users: " + e.message);
        }

        console.log("\n3. Verifying Schema (attempt_count check)...");
        // Check if submissions table has the new column
        // Check if submissions table has the new column in the target schema
        const targetSchema = process.env.ORACLE_DB_SCHEMA || user;
        try {
            const result = await connection.execute(
                `SELECT column_name FROM all_tab_columns WHERE table_name = 'SUBMISSIONS' AND column_name = 'ATTEMPT_COUNT' AND owner = UPPER(:schema)`,
                [targetSchema]
            );
            
            if (result.rows.length > 0) {
                console.log("✅ 'attempt_count' column FOUND. Schema is up to date.");
            } else {
                console.error("❌ 'attempt_count' column NOT FOUND in schema " + targetSchema);
                console.error("   ACTION REQUIRED: Run 'ALTER TABLE submissions ADD (attempt_count NUMBER DEFAULT 0);' in OCI SQL Console.");
            }
        } catch (err) {
            console.error("Error checking columns:", err);
        }

        await connection.close();

    } catch (err) {
        console.error("❌ Connection Failed:", err);
    }
}

testConnection();
