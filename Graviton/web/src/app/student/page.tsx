'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/AuthContext';
import { Store } from '@/lib/store';
import { Lab, Submission } from '@/lib/types';
import styles from '@/app/dashboard.module.css';
import Link from 'next/link';
import Footer from '@/components/Footer';

export default function StudentDashboard() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const [labs, setLabs] = useState<Lab[]>([]);
  const [submissions, setSubmissions] = useState<Submission[]>([]);

  useEffect(() => {
    if (!isLoading && (!user || user.role !== 'student')) {
      router.push('/');
      return;
    }
  }, [user, isLoading, router]);

  useEffect(() => {
    if (user) {
      setLabs(Store.getLabs());
      setSubmissions(Store.getSubmissions(user.id));
    }
  }, [user]);

  if (isLoading || !user) return null;

  return (
    <div>
      <header className={styles.header}>
        <div>
          <h1 className={styles.title}>Student Dashboard</h1>
          <p style={{ color: 'var(--text-muted)' }}>Section {user.section}</p>
        </div>
      </header>

      <div className={styles.grid}>
        {labs.map(lab => {
          const sub = submissions.find(s => s.labId === lab.id);
          const status = sub ? sub.status : 'new';
          
          return (
            <Link key={lab.id} href={`/student/lab/${lab.id}`} className={styles.card}>
              <div className={styles.cardHeader}>
                <span className={styles.labTitle}>{lab.title}</span>
                <span className={`${styles.status} ${
                  status === 'submitted' ? styles.statusSubmitted : 
                  status === 'draft' ? styles.statusDraft : styles.statusNew
                }`}>
                  {status}
                </span>
              </div>
              <div className={styles.cardBody}>
                Some description about the lab could go here.
                {sub?.score !== undefined && (
                  <div style={{ marginTop: '1rem', color: 'var(--text-main)' }}>
                    Score: <strong>{sub.score} / 100</strong>
                  </div>
                )}
              </div>
              <div className={styles.cardFooter}>
                <span className={styles.actionBtn}>
                   {status === 'submitted' ? 'View Submission' : 'Start / Continue'} →
                </span>
              </div>
            </Link>
          );
        })}
      </div>
      <Footer />
    </div>
  );
}
