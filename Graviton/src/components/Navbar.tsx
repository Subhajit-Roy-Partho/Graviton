'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/lib/AuthContext';
import { ThemeToggle } from './ThemeToggle';
import styles from './Navbar.module.css';

export default function Navbar() {
  const { user, logout } = useAuth();
  const pathname = usePathname();
  const dashboardHref =
    user?.role === 'student' ? '/student' :
    user?.role === 'ta' ? '/ta' :
    user?.role === 'professor' ? '/professor' :
    '/';

  const navLinks = user
    ? [
        { href: dashboardHref, label: 'Workspace' },
        { href: '/how-it-works', label: 'Guide' },
        ...(user.role === 'ta' || user.role === 'professor' ? [{ href: '/admin', label: 'Authoring' }] : []),
        { href: '/info', label: 'Project' },
      ]
    : [
        { href: '/', label: 'Home' },
        { href: '/how-it-works', label: 'Guide' },
        { href: '/info', label: 'Project' },
      ];

  return (
    <nav className={styles.navbar}>
      <div className={styles.brandCluster}>
        <Link href="/" className={styles.logo}>
          <span className={styles.logoMark}>G</span>
          <span className={styles.logoText}>
            <span>Graviton</span>
            <small>Physics Labs</small>
          </span>
        </Link>
      </div>

      <div className={styles.centerNav}>
        {navLinks.map((link) => {
          const active = pathname === link.href || (link.href !== '/' && pathname?.startsWith(link.href));
          return (
            <Link key={link.href} href={link.href} className={`${styles.navLink} ${active ? styles.navLinkActive : ''}`}>
              {link.label}
            </Link>
          );
        })}
      </div>

      <div className={styles.actions}>
        <ThemeToggle />
        {user && (
          <>
            <span className={styles.userInfo}>
              <strong>{user.name}</strong>
              <span className={styles.role}>{user.role}</span>
            </span>
            <button onClick={logout} className={styles.logoutBtn}>
              Sign out
            </button>
          </>
        )}
      </div>
    </nav>
  );
}
