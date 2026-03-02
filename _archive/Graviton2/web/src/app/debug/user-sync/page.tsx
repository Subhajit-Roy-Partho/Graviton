'use client';

import { useState } from 'react';
import styles from './debug.module.css';

interface UserStatus {
  sessionUser: {
    id: string;
    email?: string;
    name?: string;
    role?: string;
  };
  dbUser?: {
    id: string;
    username: string;
    name: string;
    role: string;
    canvas_user_id: string;
  } | null;
  status?: string;
  idMatch?: boolean;
  message?: string;
  dbStatus?: string;
}

interface SyncResponse {
  success: boolean;
  message?: string;
  user?: any;
  wasExisting?: boolean;
  previousData?: any;
  error?: string;
}

export default function UserDebugPage() {
  const [userStatus, setUserStatus] = useState<UserStatus | null>(null);
  const [syncResponse, setSyncResponse] = useState<SyncResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const checkStatus = async () => {
    setLoading(true);
    setError(null);
    setSyncResponse(null);
    
    try {
      const res = await fetch('/api/user/sync');
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}: ${await res.text()}`);
      }
      const data = await res.json();
      setUserStatus(data);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const syncUser = async () => {
    setLoading(true);
    setError(null);
    
    try {
      const res = await fetch('/api/user/sync', { method: 'POST' });
      if (!res.ok) {
        const errorText = await res.text();
        throw new Error(`HTTP ${res.status}: ${errorText}`);
      }
      const data = await res.json();
      setSyncResponse(data);
      
      // Refresh status after sync
      setTimeout(checkStatus, 500);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={styles.container}>
      <h1 className={styles.title}>User Database Sync Debug</h1>
      
      <div className={styles.section}>
        <p className={styles.description}>
          If you're experiencing issues when submitting labs,
          use this page to check if your user account is properly synced with the database.
        </p>
      </div>

      <div className={styles.actions}>
        <button 
          className={styles.btn} 
          onClick={checkStatus}
          disabled={loading}
        >
          {loading ? 'Checking...' : 'Check User Status'}
        </button>
        
        <button 
          className={`${styles.btn} ${styles.btnSync}`}
          onClick={syncUser}
          disabled={loading}
        >
          {loading ? 'Syncing...' : 'Sync User to Database'}
        </button>
      </div>

      {error && (
        <div className={styles.error}>
          <strong>Error:</strong> {error}
        </div>
      )}

      {syncResponse && (
        <div className={syncResponse.success ? styles.success : styles.error}>
          <h3>Sync Result</h3>
          <p><strong>{syncResponse.message}</strong></p>
          {syncResponse.user && (
            <pre className={styles.code}>
              {JSON.stringify(syncResponse.user, null, 2)}
            </pre>
          )}
          {syncResponse.wasExisting && syncResponse.previousData && (
            <details>
              <summary>Previous Data</summary>
              <pre className={styles.code}>
                {JSON.stringify(syncResponse.previousData, null, 2)}
              </pre>
            </details>
          )}
        </div>
      )}

      {userStatus && (
        <div className={styles.status}>
          <h2>Current Status</h2>
          
          <div className={styles.statusCard}>
            <h3>Session User (Frontend)</h3>
            <table className={styles.table}>
              <tbody>
                <tr>
                  <td><strong>ID:</strong></td>
                  <td><code className={styles.inlineCode}>{userStatus.sessionUser.id}</code></td>
                </tr>
                <tr>
                  <td><strong>Email:</strong></td>
                  <td>{userStatus.sessionUser.email || 'N/A'}</td>
                </tr>
                <tr>
                  <td><strong>Name:</strong></td>
                  <td>{userStatus.sessionUser.name || 'N/A'}</td>
                </tr>
                <tr>
                  <td><strong>Role:</strong></td>
                  <td>{userStatus.sessionUser.role || 'N/A'}</td>
                </tr>
              </tbody>
            </table>
          </div>

          {userStatus.dbStatus === 'not_configured' ? (
            <div className={`${styles.statusCard} ${styles.warning}`}>
              <h3>Database Status</h3>
              <p>Database not configured. Running in local-only mode.</p>
            </div>
          ) : userStatus.dbUser ? (
            <div className={styles.statusCard}>
              <h3>Database User</h3>
              <table className={styles.table}>
                <tbody>
                  <tr>
                    <td><strong>ID:</strong></td>
                    <td><code className={styles.inlineCode}>{userStatus.dbUser.id}</code></td>
                  </tr>
                  <tr>
                    <td><strong>Canvas ID:</strong></td>
                    <td><code className={styles.inlineCode}>{userStatus.dbUser.canvas_user_id}</code></td>
                  </tr>
                  <tr>
                    <td><strong>Username:</strong></td>
                    <td>{userStatus.dbUser.username}</td>
                  </tr>
                  <tr>
                    <td><strong>Name:</strong></td>
                    <td>{userStatus.dbUser.name}</td>
                  </tr>
                  <tr>
                    <td><strong>Role:</strong></td>
                    <td>{userStatus.dbUser.role}</td>
                  </tr>
                </tbody>
              </table>
              
              {userStatus.idMatch !== undefined && (
                <div className={userStatus.idMatch ? styles.success : styles.warning}>
                  <strong>ID Match: {userStatus.idMatch ? '✓ Yes' : '✗ No (This may cause issues!)'}</strong>
                </div>
              )}
            </div>
          ) : (
            <div className={`${styles.statusCard} ${styles.warning}`}>
              <h3>Database User</h3>
              <p><strong>⚠️ User not found in database!</strong></p>
              <p>{userStatus.message}</p>
              <button className={`${styles.btn} ${styles.btnSync}`} onClick={syncUser}>
                Sync User Now
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
