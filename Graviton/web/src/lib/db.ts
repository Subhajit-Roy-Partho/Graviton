import oracledb from 'oracledb';

// Enable Thick mode if using Wallet with older client libraries, but Thin mode (default) 
// is usually sufficient for DB 19c+ and ATP. 
// For ATP with Wallet in Thin mode, we need to point to the wallet directory.

if (process.env.ORACLE_LIB_DIR && process.platform === 'darwin') {
  try {
    oracledb.initOracleClient({ libDir: process.env.ORACLE_LIB_DIR });
  } catch (err) {
    console.warn('Failed to initialize Oracle Client (Thick mode), falling back to Thin mode if possible.', err);
  }
}

const dbConfig = {
  user: process.env.ORACLE_DB_USER,
  password: process.env.ORACLE_DB_PASSWORD,
  connectString: process.env.ORACLE_DB_CONNECT_STRING,
  // For ATP, if using a Wallet via Thin driver (node-oracledb 6+), 
  // you might just need the TNS name if TNS_ADMIN env var is set, 
  // or configure it explicitly.
};

let pool: oracledb.Pool | null = null;

export async function getDbPool() {
  if (!pool) {
    // Basic validation
    if (!dbConfig.user || !dbConfig.password || !dbConfig.connectString) {
      console.warn('Oracle DB Credentials missing. DB operations will fail.');
      return null;
    }

    try {
      pool = await oracledb.createPool({
        ...dbConfig,
        poolMin: 1,
        poolMax: 4,
        poolIncrement: 1,
      });
      console.log('Oracle DB Pool created successfully.');
    } catch (err) {
      console.error('Failed to create Oracle DB Pool:', err);
      throw err;
    }
  }
  return pool;
}

export async function closeDbPool() {
  if (pool) {
    try {
      await pool.close(10); // Force close after 10 seconds
      pool = null;
    } catch (err) {
      console.error('Error closing Oracle DB Pool:', err);
    }
  }
}
