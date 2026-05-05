'use client';
import Link from 'next/link';
import { useAuth } from '@/lib/AuthContext';
import { ThemeToggle } from './ThemeToggle';
import styles from './Navbar.module.css';

export default function Navbar() {
  const { user, logout } = useAuth();

  return (
    <nav className={styles.navbar}>
      <div className={styles.logo}>
        <Link href="/">
          GRAVITON
        </Link>
      </div>
      
      <div className={styles.actions}>
        <ThemeToggle />
        {user && (
          <>
            {(user.role === 'ta' || user.role === 'professor') && (
              <Link href="/admin" className={styles.logoutBtn} style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}>
                Admin
              </Link>
            )}
            <span className={styles.userInfo}>
              {user.name} <span className={styles.role}>({user.role})</span>
            </span>
            <button onClick={logout} className={styles.logoutBtn}>
              Logout
            </button>
          </>
        )}
      </div>
    </nav>
  );
}
