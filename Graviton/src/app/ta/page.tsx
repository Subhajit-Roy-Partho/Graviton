'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/AuthContext';
import { Store } from '@/lib/store';
import { Submission, User } from '@/lib/types';
import styles from './ta.module.css';
import Link from 'next/link';

export default function TADashboard() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const [submissions, setSubmissions] = useState<Submission[]>([]);

  useEffect(() => {
    if (!isLoading && (!user || user.role !== 'ta')) {
      router.push('/');
      return;
    }
  }, [user, isLoading, router]);

  useEffect(() => {
    if (user?.assignedSections) {
      // Get all submissions
      const allSubmissions = Store.getSubmissions();
      // Filter by assigned sections
      const relevant = allSubmissions.filter(s => user.assignedSections?.includes(s.section));
      setSubmissions(relevant);
    }
  }, [user]);

  if (isLoading || !user) return null;

  return (
    <div className={styles.container}>
      <h1 className={styles.title}>TA Dashboard</h1>
      <p style={{ color: 'var(--text-muted)', marginBottom: '2rem' }}>
        Assigned Sections: {user.assignedSections?.join(', ')}
      </p>

      <section className={styles.callout}>
        <div>
          <h2 className={styles.calloutTitle}>Authoring workspace</h2>
          <p className={styles.calloutText}>
            The admin editor now starts with pre-seeded worksheet and rubric drafts for Labs 1, 2, and 5 through 10.
            Open it when you need to adjust the faculty starting point before grading.
          </p>
        </div>
        <Link href="/admin" className={styles.calloutButton}>
          Open authoring workspace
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
