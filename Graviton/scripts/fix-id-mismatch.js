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

// Stored Procedure Source (Refreshed logic)
const spSource = `
CREATE OR REPLACE PROCEDURE sync_oci_user(
    p_oci_id IN VARCHAR2,
    p_username IN VARCHAR2,
    p_name IN VARCHAR2,
    p_role IN VARCHAR2
) AS
BEGIN
    MERGE INTO users u
    USING (SELECT p_oci_id AS oid FROM dual) t
    ON (u.id = t.oid) -- Match on ID = OCI_ID now
    WHEN MATCHED THEN
        UPDATE SET 
            name = p_name, 
            role = p_role, 
            updated_at = CURRENT_TIMESTAMP
    WHEN NOT MATCHED THEN
        INSERT (id, username, name, role, oci_id, created_at)
        VALUES (p_oci_id, p_username, p_name, p_role, p_oci_id, CURRENT_TIMESTAMP);
    
    COMMIT;
END;
`;

// Helper to disable conflicting constraint if modify fails
const disableConstraintSQL = `ALTER TABLE submissions DISABLE CONSTRAINT fk_submission_user`;
const enableConstraintSQL = `ALTER TABLE submissions ENABLE CONSTRAINT fk_submission_user`;

async function fixSchema() {
    console.log("🔧 Fixing Schema Mismatch & SP...");

    const dbConfig = {
        user: process.env.ORACLE_DB_USER,
        password: process.env.ORACLE_DB_PASSWORD,
        connectString: process.env.ORACLE_DB_CONNECT_STRING,
        walletLocation: process.env.TNS_ADMIN,
        walletPassword: process.env.ORACLE_WALLET_PASSWORD,
    };

    let connection;
    try {
        connection = await oracledb.getConnection(dbConfig);
        console.log("   ✅ Connected to DB.");

        // 1. Clear Data (Essential because incompatible IDs might exist)
        console.log("   1. Clearing Users/Submissions to prevent conflicts...");
        try {
            await connection.execute(`DELETE FROM submission_sections`); // Child of submissions
            await connection.execute(`DELETE FROM submissions`);         // Child of users
            await connection.execute(`DELETE FROM users`);               // Parent
            console.log("      ✅ Data Cleared.");
        } catch (e) {
            console.warn("      ⚠️  Warning clearing data (might be empty):", e.message);
        }

        // 2. ALTER Columns
        console.log("   2. Expanding ID columns to VARCHAR2(255)...");
        try {
            // Must disable FK to alter parent column safely in strict modes, 
            // but since data is empty, direct alter often works. using safe approach.
            await connection.execute(disableConstraintSQL);
            
            await connection.execute(`ALTER TABLE users MODIFY (id VARCHAR2(255))`);
            console.log("      ✅ users.id expanded.");
            
            // Re-enable/Modify child
            await connection.execute(`ALTER TABLE submissions MODIFY (student_id VARCHAR2(255))`);
            console.log("      ✅ submissions.student_id expanded.");

            await connection.execute(enableConstraintSQL);
        } catch (e) {
            console.error("      ❌ Failed to alter columns:", e.message);
            // If error is "column to be modified must be empty to decrease precision...", 
            // but we are increasing. Usually works. 
        }

        // 3. Recompile Procedure
        console.log("   3. Recompiling 'sync_oci_user'...");
        await connection.execute(spSource);
        console.log("      ✅ SP Recompiled.");
        
        // 4. Grant (Just in case)
        console.log("   4. Ensuring Grants...");
        try {
             await connection.execute(`GRANT EXECUTE ON sync_oci_user TO student_app_role`);
             console.log("      ✅ Grant success.");
        } catch (e) {}

    } catch (err) {
        console.error("\n❌ FATAL ERROR:", err);
    } finally {
        if (connection) {
            try { await connection.close(); } catch (e) {}
        }
    }
}

fixSchema();
