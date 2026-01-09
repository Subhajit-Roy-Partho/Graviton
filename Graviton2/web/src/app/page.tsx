'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/AuthContext';
import Link from 'next/link';
import Footer from '@/components/Footer';
import styles from './home.module.css';

export default function Home() {
  const [username, setUsername] = useState('');
  const [showGuestForm, setShowGuestForm] = useState(false);
  const [guestName, setGuestName] = useState('');
  const [guestId, setGuestId] = useState('');
  const [rememberMe, setRememberMe] = useState(false);

  // Destructure all needed values from useAuth at the top level
  const { login, guestLogin, user, isLoading, isMockAuth } = useAuth();
  const router = useRouter();

  // Load saved guest credentials on mount if "Remember Me" was checked
  useEffect(() => {
    const savedCredentials = localStorage.getItem('graviton_guest_credentials');
    if (savedCredentials) {
      try {
        const { name, id } = JSON.parse(savedCredentials);
        setGuestName(name);
        setGuestId(id);
        setRememberMe(true);
      } catch (e) {
        console.error('Failed to parse saved credentials', e);
        localStorage.removeItem('graviton_guest_credentials');
      }
    }
  }, []);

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

  const handleGuestSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!guestName.trim() || !guestId.trim()) return;
    
    // Save credentials if Remember Me is checked
    if (rememberMe) {
      localStorage.setItem('graviton_guest_credentials', JSON.stringify({
        name: guestName,
        id: guestId
      }));
    } else {
      localStorage.removeItem('graviton_guest_credentials');
    }
    
    guestLogin(guestName, guestId);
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
          /* Canvas OIDC / Guest Login */
          <div style={{ textAlign: 'center' }}>
            {showGuestForm ? (
              <form onSubmit={handleGuestSubmit}>
                 <p className={styles.label} style={{ marginBottom: '1.5rem' }}>
                  Guest Access
                </p>
                <div className={styles.inputGroup} style={{textAlign: 'left'}}>
                  <label className={styles.label}>Full Name</label>
                  <input 
                    className={styles.input} 
                    type="text" 
                    placeholder="e.g. John Doe" 
                    value={guestName} 
                    onChange={e => setGuestName(e.target.value)}
                    required
                  />
                </div>
                <div className={styles.inputGroup} style={{textAlign: 'left', marginTop: '1rem'}}>
                  <label className={styles.label}>Student ID / Email</label>
                  <input 
                    className={styles.input} 
                    type="text" 
                    placeholder="e.g. 123456789" 
                    value={guestId} 
                    onChange={e => setGuestId(e.target.value)}
                    required
                  />
                </div>
                <div style={{textAlign: 'left', marginTop: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem'}}>
                  <input 
                    type="checkbox" 
                    id="rememberMe"
                    checked={rememberMe}
                    onChange={e => setRememberMe(e.target.checked)}
                    style={{width: 'auto', cursor: 'pointer'}}
                  />
                  <label htmlFor="rememberMe" style={{fontSize: '0.9rem', color: '#888', cursor: 'pointer'}}>
                    Remember me
                  </label>
                </div>
                <button type="submit" className={styles.button} style={{marginTop: '1.5rem'}}>
                  Start Session
                </button>
                <button 
                  type="button" 
                  className={styles.backButton} 
                  onClick={() => setShowGuestForm(false)}
                  style={{marginTop: '1rem', background: 'none', border: 'none', color: '#888', cursor: 'pointer'}}
                >
                  Cancel
                </button>
              </form>
            ) : (
              <>
                <p className={styles.label} style={{ marginBottom: '1.5rem' }}>
                  Please sign in with your Canvas credentials
                </p>
                
                <button onClick={() => login('')} className={styles.button}>
                  Login with Canvas
                </button>

                <div className={styles.divider} style={{ margin: '1.5rem 0', borderTop: '1px solid #333' }}></div>

                <button 
                  onClick={() => setShowGuestForm(true)} 
                  className={styles.button}
                  style={{ backgroundColor: 'transparent', border: '1px solid #444' }}
                >
                  Continue as Guest
                </button>
                
                <div className={styles.helperText} style={{ marginTop: '2rem' }}>
                  <p>Protected by Canvas LMS</p>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      <Footer />
    </div>
  );
}
