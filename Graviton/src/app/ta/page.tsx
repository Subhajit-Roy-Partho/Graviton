'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/AuthContext';
import { Store } from '@/lib/store';
import styles from './ta.module.css';
import Link from 'next/link';

export default function TADashboard() {
  const { user, isLoading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!isLoading && (!user || user.role !== 'ta')) {
      router.push('/');
      return;
    }
  }, [user, isLoading, router]);

  const submissions = user?.assignedSections
    ? Store.getSubmissions().filter((submission) => user.assignedSections?.includes(submission.section))
    : [];

  if (isLoading || !user) return null;

  const gradedCount = submissions.filter((submission) => submission.status === 'graded').length;
  const submittedCount = submissions.filter((submission) => submission.status === 'submitted').length;

  return (
    <div className={styles.page}>
      <section className={styles.hero}>
        <div className={styles.heroCopy}>
          <span className={styles.eyebrow}>TA workspace</span>
          <h1 className={styles.title}>Section review dashboard</h1>
          <p className={styles.subtitle}>
            Review assigned sections, open grading quickly, and switch to authoring only when a worksheet needs changes.
          </p>
          <div className={styles.tagRow}>
            <span className={styles.tag}>Assigned sections: {user.assignedSections?.join(', ')}</span>
            <span className={styles.tag}>{submissions.length} visible submissions</span>
          </div>
        </div>

        <div className={styles.statGrid}>
          <div className={styles.statCard}>
            <span className={styles.statValue}>{gradedCount}</span>
            <span className={styles.statLabel}>Graded</span>
          </div>
          <div className={styles.statCard}>
            <span className={styles.statValue}>{submittedCount}</span>
            <span className={styles.statLabel}>Awaiting review</span>
          </div>
          <div className={styles.statCard}>
            <span className={styles.statValue}>{Math.max(submissions.length - gradedCount, 0)}</span>
            <span className={styles.statLabel}>In progress</span>
          </div>
        </div>
      </section>

      <section className={styles.callout}>
        <div>
          <h2 className={styles.calloutTitle}>Lab authoring</h2>
          <p className={styles.calloutText}>
            Open the authoring area to update worksheet or rubric content before grading or publishing.
          </p>
        </div>
        <Link href="/admin" className={styles.calloutButton}>
          Open authoring
        </Link>
      </section>

      <div className={styles.tableContainer}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Student Name</th>
              <th>Lab</th>
              <th>Status</th>
              <th>Score</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {submissions.length === 0 ? (
              <tr>
                <td colSpan={5} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                  No submissions found.
                </td>
              </tr>
            ) : (
              submissions.map(sub => (
                <tr key={`${sub.labId}-${sub.studentId}`}>
                  <td>{sub.studentName}</td>
                  <td>{sub.labId}</td>
                  <td>
                    <span className={`${styles.badge} ${
                      sub.status === 'graded' ? styles.graded : 
                      sub.status === 'submitted' ? styles.submitted : styles.draft
                    }`}>
                      {sub.status}
                    </span>
                  </td>
                  <td>{sub.score !== undefined ? sub.score : '-'}</td>
                  <td>
                    <Link href={`/grade/${sub.labId}/${sub.studentId}`} className={styles.link}>
                      Grade / Review
                    </Link>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
