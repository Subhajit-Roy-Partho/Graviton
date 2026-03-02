'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/AuthContext';
import Link from 'next/link';
import Footer from '@/components/Footer';
import styles from './home.module.css';

export default function Home() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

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
    setError('');
    
    if (!username.trim() || (!isMockAuth && !password.trim())) {
      setError('Please enter both username and password');
      return;
    }

    setIsSubmitting(true);
    
    try {
      await login(username, password);
    } catch (err: any) {
      setError(err.message || 'Login failed. Please check your credentials.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGuestLogin = async () => {
    setError('');
    setIsSubmitting(true);
    
    try {
      await login('guest', '');
    } catch (err: any) {
      setError(err.message || 'Guest login failed.');
    } finally {
      setIsSubmitting(false);
    }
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
          /* Mock Authentication Form */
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
          /* Password Authentication Form */
          <form onSubmit={handleSubmit}>
            <p className={styles.label} style={{ marginBottom: '1.5rem', textAlign: 'center' }}>
              Sign in to Graviton
            </p>

            {error && (
              <div style={{ 
                marginBottom: '1rem', 
                padding: '0.75rem', 
                background: '#ff000020', 
                border: '1px solid #ff000040',
                borderRadius: '4px',
                color: '#ff6b6b',
                fontSize: '0.9rem'
              }}>
                {error}
              </div>
            )}

            <div className={styles.inputGroup}>
              <label htmlFor="username" className={styles.label}>
                Username
              </label>
              <input
                id="username"
                type="text"
                className={styles.input}
                placeholder="Enter your username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                disabled={isSubmitting}
              />
            </div>

            <div className={styles.inputGroup} style={{ marginTop: '1rem' }}>
              <label htmlFor="password" className={styles.label}>
                Password
              </label>
              <div style={{ position: 'relative' }}>
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  className={styles.input}
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  disabled={isSubmitting}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  style={{
                    position: 'absolute',
                    right: '10px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'none',
                    border: 'none',
                    color: '#888',
                    cursor: 'pointer',
                    fontSize: '0.9rem',
                    padding: '5px'
                  }}
                  tabIndex={-1}
                >
                  {showPassword ? '🙈' : '👁️'}
                </button>
              </div>
            </div>

            <button 
              type="submit" 
              className={styles.button} 
              style={{ marginTop: '1.5rem' }}
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Signing in...' : 'Sign In'}
            </button>

            <div style={{ marginTop: '1.5rem', textAlign: 'center' }}>
              <button 
                type="button" 
                onClick={() => handleGuestLogin()} 
                className={styles.button}
                style={{ 
                  background: 'transparent', 
                  border: '1px solid rgba(255,255,255,0.2)',
                  marginTop: '0.5rem'
                }}
              >
                Continue as Guest
              </button>
            </div>
          </form>
        )}
      </div>

      <Footer />
    </div>
  );
}
