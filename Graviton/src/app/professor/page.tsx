'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/AuthContext';
import { Store } from '@/lib/store';
import { Submission } from '@/lib/types';
import styles from '@/app/ta/ta.module.css'; // Reusing TA styles
import Link from 'next/link';

export default function ProfessorDashboard() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const [submissions, setSubmissions] = useState<Submission[]>([]);

  useEffect(() => {
    if (!isLoading && (!user || user.role !== 'professor')) {
      router.push('/');
      return;
    }
  }, [user, isLoading, router]);

  useEffect(() => {
    if (user) {
      setSubmissions(Store.getSubmissions());
    }
  }, [user]);

  if (isLoading || !user) return null;

  return (
    <div className={styles.container}>
      <h1 className={styles.title}>Professor Dashboard</h1>
      <p style={{ color: 'var(--text-muted)', marginBottom: '2rem' }}>
        Overview of all sections
      </p>

      <section className={styles.callout}>
        <div>
          <h2 className={styles.calloutTitle}>Authoring workspace</h2>
          <p className={styles.calloutText}>
            The admin editor now includes pre-seeded worksheet and rubric drafts for Labs 1, 2, and 5 through 10,
            so faculty can revise the current starting point before publishing updates.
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
              <th>Student</th>
              <th>Section</th>
              <th>Lab</th>
              <th>Status</th>
              <th>Score</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {submissions.map(sub => (
              <tr key={`${sub.labId}-${sub.studentId}`}>
                <td>{sub.studentName}</td>
                <td>{sub.section}</td>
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
                    Review
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
