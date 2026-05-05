'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Footer from '@/components/Footer';
import { useAuth } from '@/lib/AuthContext';
import styles from './home.module.css';

const scopePoints = [
  {
    title: 'During lab',
    description: 'Students open a worksheet, enter values, use tables or whiteboards where needed, and keep work in one place.',
  },
  {
    title: 'After submission',
    description: 'Teaching assistants review section work, grade responses, and return feedback without switching systems.',
  },
  {
    title: 'Course maintenance',
    description: 'Instructors manage course-wide oversight and update worksheet content from the authoring area.',
  },
];

const roleCards = [
  {
    title: 'Students',
    label: 'Course work',
    description: 'Open worksheets, save progress, submit attempts, and review instructor feedback.',
  },
  {
    title: 'Teaching assistants',
    label: 'Section review',
    description: 'See assigned sections, move into grading quickly, and keep review work separate from editing.',
  },
  {
    title: 'Instructors',
    label: 'Course control',
    description: 'Review all sections, author labs, inspect history, and publish updates when needed.',
  },
];

function getErrorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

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

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');

    if (!username.trim() || (!isMockAuth && !password.trim())) {
      setError('Please enter both username and password.');
      return;
    }

    setIsSubmitting(true);

    try {
      await login(username, password);
    } catch (error: unknown) {
      setError(getErrorMessage(error, 'Login failed. Please check your credentials.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGuestLogin = async () => {
    setError('');
    setIsSubmitting(true);

    try {
      await login('guest', '');
    } catch (error: unknown) {
      setError(getErrorMessage(error, 'Guest login failed.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) return null;

  return (
    <div className={styles.page}>
      <section className={styles.hero}>
        <div className={styles.heroCopy}>
          <span className={styles.eyebrow}>ASU PHY 113</span>
          <h1 className={styles.title}>Physics lab worksheets, submissions, and grading in one place.</h1>
          <p className={styles.subtitle}>
            This tool is used for Arizona State University physics labs. Students sign in to complete worksheets and submit work, while
            teaching assistants and instructors use the same system to review, grade, and manage labs.
          </p>

          <div className={styles.heroActions}>
            <Link href="/how-it-works" className={styles.primaryLink}>
              Open guide
            </Link>
            <Link href="/info" className={styles.secondaryLink}>
              Project details
            </Link>
          </div>

          <div className={styles.proofRow}>
            <span>Students</span>
            <span>Teaching assistants</span>
            <span>Instructors</span>
          </div>
        </div>

        <aside className={styles.loginCard}>
          <div className={styles.cardHeader}>
            <span className={styles.cardEyebrow}>Access</span>
            <h2>Sign in</h2>
            <p>Use your course account, or use a local demo login when mock authentication is enabled.</p>
          </div>

          {isMockAuth ? (
            <>
              <form onSubmit={handleSubmit} className={styles.form}>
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
                    onChange={(event) => setUsername(event.target.value)}
                    disabled={isSubmitting}
                  />
                </div>
                <button type="submit" className={styles.primaryButton} disabled={isSubmitting}>
                  {isSubmitting ? 'Signing in...' : 'Enter workspace'}
                </button>
              </form>

              <div className={styles.demoBlock}>
                <span className={styles.demoLabel}>Local demo accounts</span>
                <div className={styles.demoCredentials}>
                  <span className={styles.code}>student1</span>
                  <span className={styles.code}>ta1</span>
                  <span className={styles.code}>prof</span>
                </div>
              </div>
            </>
          ) : (
            <form onSubmit={handleSubmit} className={styles.form}>
              {error ? <div className={styles.errorBanner}>{error}</div> : null}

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
                  onChange={(event) => setUsername(event.target.value)}
                  autoComplete="username"
                  disabled={isSubmitting}
                />
              </div>

              <div className={styles.inputGroup}>
                <label htmlFor="password" className={styles.label}>
                  Password
                </label>
                <div className={styles.passwordField}>
                  <input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    className={styles.input}
                    placeholder="Enter your password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    autoComplete="current-password"
                    disabled={isSubmitting}
                  />
                  <button
                    type="button"
                    className={styles.passwordToggle}
                    onClick={() => setShowPassword((current) => !current)}
                    tabIndex={-1}
                  >
                    {showPassword ? 'Hide' : 'Show'}
                  </button>
                </div>
              </div>

              <button type="submit" className={styles.primaryButton} disabled={isSubmitting}>
                {isSubmitting ? 'Signing in...' : 'Sign in'}
              </button>

              <button type="button" onClick={handleGuestLogin} className={styles.secondaryButton} disabled={isSubmitting}>
                Continue as guest
              </button>
            </form>
          )}
        </aside>
      </section>

      <section className={styles.storySection}>
        <div className={styles.storyPanel}>
          <span className={styles.eyebrow}>What It Covers</span>
          <h2>Built for course work inside PHY 113.</h2>
          <div className={styles.workflowList}>
            {scopePoints.map((item, index) => (
              <div key={item.title} className={styles.workflowItem}>
                <span className={styles.workflowNumber}>0{index + 1}</span>
                <div>
                  <h3>{item.title}</h3>
                  <p>{item.description}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className={styles.rolePanel}>
          <span className={styles.eyebrow}>Roles</span>
          <h2>Each role gets the tools it needs.</h2>
          <div className={styles.roleGrid}>
            {roleCards.map((role) => (
              <article key={role.title} className={styles.roleCard}>
                <span className={styles.roleLabel}>{role.label}</span>
                <h3>{role.title}</h3>
                <p>{role.description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <Footer />
    </div>
  );
}
