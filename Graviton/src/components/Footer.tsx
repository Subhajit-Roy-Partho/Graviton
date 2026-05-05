'use client';

import Link from 'next/link';
import styles from './Footer.module.css';

export default function Footer() {
  return (
    <footer className={styles.footer}>
      <div className={styles.inner}>
        <div className={styles.brandBlock}>
          <span className={styles.kicker}>ASU PHY 113</span>
          <h2 className={styles.title}>Physics lab worksheets, submissions, and grading.</h2>
          <p className={styles.copy}>
            Internal tool for Arizona State University students, teaching assistants, and instructors.
          </p>
        </div>

        <div className={styles.linkGrid}>
          <div>
            <h3 className={styles.columnTitle}>Navigate</h3>
            <Link href="/">Home</Link>
            <Link href="/how-it-works">Guide</Link>
            <Link href="/info">Project</Link>
          </div>
          <div>
            <h3 className={styles.columnTitle}>Credits</h3>
            <span>Developed by Subhajit Roy</span>
            <span>Extended by Reuben Roy</span>
            <a href="mailto:sroy85@asu.edu">sroy85@asu.edu</a>
            <span>Arizona State University</span>
          </div>
        </div>
      </div>

      <div className={styles.legalRow}>
        <span>Arizona State University physics lab tool.</span>
        <span className={styles.mono}>Internal use</span>
      </div>
    </footer>
  );
}
