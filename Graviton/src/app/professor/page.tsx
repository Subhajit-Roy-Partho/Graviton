'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/AuthContext';
import styles from '@/app/ta/ta.module.css'; // Reusing TA styles
import Link from 'next/link';

interface ReviewerSubmissionQueueItem {
  id: string;
  labId: string;
  labTitle: string;
  studentId: string;
  studentName: string;
  studentSection: string | null;
  status: 'draft' | 'submitted' | 'graded';
  totalScore: number | null;
  feedback: string | null;
  attemptCount: number;
  updatedAt: string;
}

export default function ProfessorDashboard() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const [submissions, setSubmissions] = useState<ReviewerSubmissionQueueItem[]>([]);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    if (!isLoading && (!user || user.role !== 'professor')) {
      router.push('/');
      return;
    }
  }, [user, isLoading, router]);

  useEffect(() => {
    if (!user || user.role !== 'professor') {
      return;
    }

    fetch('/api/grade/submissions')
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.error || 'Unable to load reviewer queue.');
        }
        setSubmissions(data.submissions || []);
        setLoadError('');
      })
      .catch((error) => {
        console.error('[Professor Dashboard] Failed to load reviewer queue:', error);
        setLoadError(error instanceof Error ? error.message : 'Unable to load reviewer queue.');
      });
  }, [user]);

  if (isLoading || !user) return null;

  const gradedCount = submissions.filter((submission) => submission.status === 'graded').length;
  const submittedCount = submissions.filter((submission) => submission.status === 'submitted').length;

  return (
    <div className={styles.page}>
      <section className={styles.hero}>
        <div className={styles.heroCopy}>
          <span className={styles.eyebrow}>Professor workspace</span>
          <h1 className={styles.title}>Course-wide grading and publishing oversight</h1>
          <p className={styles.subtitle}>
            Review every section, move between grading and authoring, and keep the course workflow up to date.
          </p>
          <div className={styles.tagRow}>
            <span className={styles.tag}>All sections visible</span>
            <span className={styles.tag}>{submissions.length} tracked submissions</span>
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
            <span className={styles.statLabel}>Still active</span>
          </div>
        </div>
      </section>

      <section className={styles.callout}>
        <div>
          <h2 className={styles.calloutTitle}>Lab authoring</h2>
          <p className={styles.calloutText}>
            Open the authoring area to update worksheet drafts, preview changes, and publish lab updates.
          </p>
        </div>
        <Link href="/admin" className={styles.calloutButton}>
          Open authoring
        </Link>
      </section>

      <div className={styles.tableContainer}>
        {loadError ? (
          <div style={{ marginBottom: '1rem', color: '#b91c1c', fontWeight: 600 }}>{loadError}</div>
        ) : null}
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Student</th>
              <th>Section</th>
              <th>Lab</th>
              <th>Status</th>
              <th>Score</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {submissions.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                  No submissions found.
                </td>
              </tr>
            ) : (
              submissions.map(sub => (
                <tr key={sub.id}>
                  <td>{sub.studentName}</td>
                  <td>{sub.studentSection || '-'}</td>
                  <td>{sub.labTitle}</td>
                  <td>
                    <span className={`${styles.badge} ${
                      sub.status === 'graded' ? styles.graded : 
                      sub.status === 'submitted' ? styles.submitted : styles.draft
                    }`}>
                      {sub.status}
                    </span>
                  </td>
                  <td>{sub.totalScore !== null && sub.totalScore !== undefined ? sub.totalScore : '-'}</td>
                  <td>
                    <Link href={`/grade/${sub.labId}/${sub.studentId}`} className={styles.link}>
                      Review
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
