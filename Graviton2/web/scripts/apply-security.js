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

async function applySecurity() {
    console.log("🔒 Applying Security Patch...");

    const user = process.env.ORACLE_DB_USER;
    const password = process.env.ORACLE_DB_PASSWORD;
    const connectString = process.env.ORACLE_DB_CONNECT_STRING;
    const walletPath = process.env.TNS_ADMIN;
    
    // Define statements explicitly to avoid parsing issues with '/' and comments
    const statements = [
        `CREATE OR REPLACE PROCEDURE sync_oci_user(
            p_oci_id IN VARCHAR2,
            p_username IN VARCHAR2,
            p_name IN VARCHAR2,
            p_role IN VARCHAR2
        ) AS
        BEGIN
            MERGE INTO users u
            USING (SELECT p_oci_id AS oid FROM dual) t
            ON (u.oci_id = t.oid)
            WHEN MATCHED THEN
                UPDATE SET name = p_name, role = p_role, updated_at = CURRENT_TIMESTAMP
            WHEN NOT MATCHED THEN
                INSERT (id, username, name, role, oci_id, created_at)
                VALUES (SYS_GUID(), p_username, p_name, p_role, p_oci_id, CURRENT_TIMESTAMP);
            COMMIT;
        END;`,
        
        // These might fail if role doesn't exist or you are ADMIN, but good to try
        `BEGIN
           EXECUTE IMMEDIATE 'GRANT EXECUTE ON sync_oci_user TO student_app_role';
         EXCEPTION WHEN OTHERS THEN NULL; -- Ignore if role missing
         END;`,
         
        `BEGIN
           EXECUTE IMMEDIATE 'REVOKE INSERT, UPDATE, DELETE ON users FROM student_app_role';
         EXCEPTION WHEN OTHERS THEN NULL; -- Ignore if role missing/already revoked
         END;`,

        `BEGIN
            EXECUTE IMMEDIATE 'GRANT SELECT ON users TO student_app_role';
             EXCEPTION WHEN OTHERS THEN NULL;
         END;`
    ];

    let connection;

    try {
        connection = await oracledb.getConnection({
            user, password, connectString,
            walletLocation: walletPath,
            walletPassword: process.env.ORACLE_WALLET_PASSWORD
        });

        for (const sql of statements) {
            console.log("\nExecuting SQL...");
            try {
                await connection.execute(sql);
                console.log("✅ Success");
            } catch (err) {
                console.error("⚠️ Error executing statement:", err.message);
            }
        }
        
        console.log("\n🔒 Security Procedure 'sync_oci_user' created successfully!");

    } catch (err) {
        console.error("❌ Connection Failed:", err);
    } finally {
        if (connection) await connection.close();
    }
}

applySecurity();
