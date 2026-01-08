'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/AuthContext';
import Link from 'next/link';
import Footer from '@/components/Footer';
import styles from './home.module.css';

export default function Home() {
  const [username, setUsername] = useState('');
  // Added isMockAuth check
  const { login, user, isLoading, isMockAuth } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (user) {
      if (user.role === 'student') router.push('/student');
      else if (user.role === 'ta') router.push('/ta');
      else if (user.role === 'professor') router.push('/professor');
    }
  }, [user, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim()) return;
    await login(username);
  };

  if (isLoading) return null; 

  return (
    <div className={styles.main}>
      <div className={styles.hero}>
        <h1 className={styles.title}>GRAVITON</h1>
        <p className={styles.subtitle}>
          Next-generation physics laboratory platform. 
          Real-time collaboration, instant feedback, modern interface.
        </p>
      </div>

      <Link href="/how-it-works" className={styles.howItWorksLink}>
        <span className={styles.linkIcon}>📚</span>
        Learn How Graviton Works
        <span className={styles.linkArrow}>→</span>
      </Link>

      <div className={styles.loginCard}>
        {isMockAuth ? (
          /* Mock Authenticaton Form */
          <>
            <form onSubmit={handleSubmit}>
              <div className={styles.inputGroup}>
                <label htmlFor="username" className={styles.label}>
                  Login ID
                </label>
                <input
                  id="username"
                  type="text"
                  className={styles.input}
                  placeholder="Enter your user ID"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                />
              </div>
              <button type="submit" className={styles.button}>
                Enter Platform (Mock)
              </button>
            </form>
            <div className={styles.helperText}>
              <p>Demo Credentials:</p>
              <span className={styles.code}>student1</span> (Sec A) •{' '}
              <span className={styles.code}>ta1</span> (TA) •{' '}
              <span className={styles.code}>prof</span> (Prof)
            </div>
          </>
        ) : (
          /* OCI OIDC Login Button */
          <div style={{ textAlign: 'center' }}>
            <p className={styles.label} style={{ marginBottom: '1.5rem' }}>
              Please sign in with your institution credentials
            </p>
            
            <button onClick={() => login('')} className={styles.button}>
              Login with Oracle Cloud
            </button>
            
            <div className={styles.helperText} style={{ marginTop: '2rem' }}>
              <p>Protected by OCI Identity</p>
            </div>
          </div>
        )}
      </div>

      <Footer />
    </div>
  );
}
