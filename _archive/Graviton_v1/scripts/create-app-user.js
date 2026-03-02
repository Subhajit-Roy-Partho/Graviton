const oracledb = require('oracledb');
const fs = require('fs');
const path = require('path');

// Manually parse .env.local for ADMIN creds to create the new user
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

async function createAppUser() {
    console.log("👤 Creating Restricted App User 'graviton_app'...");

    // Connect as ADMIN
    const user = process.env.ORACLE_DB_USER; 
    
    // We expect the CURRENT .env.local to have ADMIN. If not, this script fails safely.
    if (user.toUpperCase() !== 'ADMIN') {
        console.error("❌ Current .env.local user is not ADMIN. Cannot create new users.");
        return;
    }

    const password = process.env.ORACLE_DB_PASSWORD;
    const connectString = process.env.ORACLE_DB_CONNECT_STRING;
    const walletPath = process.env.TNS_ADMIN;
    
    // Generate a strong random password for the new user
    // Requirements: 12-30 chars, uppercase, lowercase, number, special char.
    const newPassword = 'GravitonAppUser_2025!'; 

    let connection;
    try {
        connection = await oracledb.getConnection({
            user, password, connectString,
            walletLocation: walletPath,
            walletPassword: process.env.ORACLE_WALLET_PASSWORD
        });

        // 1. Create User (Drop if exists first to be clean?)
        try {
            await connection.execute(`DROP USER graviton_app CASCADE`);
            console.log("   - Dropped existing graviton_app user.");
        } catch (e) { /* Ignore if doesn't exist */ }

        await connection.execute(`CREATE USER graviton_app IDENTIFIED BY "${newPassword}"`);
        console.log("   ✅ Created User: graviton_app");

        // 2. Grant Permissions
        // - CREATE SESSION: to connect
        // - student_app_role: the restricted role we created
        await connection.execute(`GRANT CREATE SESSION TO graviton_app`);
        await connection.execute(`GRANT student_app_role TO graviton_app`);
        console.log("   ✅ Granted Roles: CREATE SESSION, student_app_role");

        // 3. Grant Quota? (Not needed if only inserting into ADMIN's tables via Role? 
        //    Actually, role allows insert, but quota is on tablespace. 
        //    Since graviton_app doesn't own the tables, it uses ADMIN's quota on the table's segment.
        //    So NO quota needed for graviton_app.)

        console.log("\n🎉 New User Created Successfully!");
        console.log(`   Username: graviton_app`);
        console.log(`   Password: ${newPassword}`);
        console.log(`   (This password should be placed in your .env.local)`);

    } catch (err) {
        console.error("❌ Failed to create user:", err);
    } finally {
        if (connection) await connection.close();
    }
}

createAppUser();
