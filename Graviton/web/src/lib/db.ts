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
  walletLocation: process.env.TNS_ADMIN,
  walletPassword: process.env.ORACLE_WALLET_PASSWORD,
};

const globalForOracle = global as unknown as { oraclePool: oracledb.Pool };
let pool: oracledb.Pool | null = globalForOracle.oraclePool || null;

export async function getDbPool() {
  if (!pool) {
    // Basic validation
    if (!dbConfig.user || !dbConfig.password || !dbConfig.connectString) {
      console.warn('Oracle DB Credentials missing. DB operations will fail.');
      return null;
    }

    try {
      // Force close existing pool if any (fix for HMR/zombie pools)
      if (globalForOracle.oraclePool) {
        console.log('[DB] Closing existing/stale pool...');
        try {
          await globalForOracle.oraclePool.close(0);
        } catch (e) {
          console.warn('[DB] Error closing stale pool (ignoring):', e);
        }
        globalForOracle.oraclePool = null as any;
      }

      console.log(`[DB] Creating new pool for ${dbConfig.user}...`);
      
      pool = await oracledb.createPool({
        ...dbConfig,
        poolMin: 0, // Lazy init: don't open connection immediately
        poolMax: 10, // Increased from 4
        poolIncrement: 1,
        poolTimeout: 60, // Wait 60s for a connection
      });
      console.log('[DB] Oracle Pool created.');
      
      // Save to global in dev
      if (process.env.NODE_ENV !== 'production') {
        globalForOracle.oraclePool = pool;
      }
    } catch (err) {
      console.error('Failed to create Oracle DB Pool:', err);
      throw err;
    }
  }
  
  // Debug Stats
  // console.log(`[DB Stats] Open: ${pool.connectionsOpen}, InUse: ${pool.connectionsInUse}`);
  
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
