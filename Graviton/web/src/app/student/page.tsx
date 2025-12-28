'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/AuthContext';
import { Store } from '@/lib/store';
import { Lab, Submission } from '@/lib/types';
import styles from '@/app/dashboard.module.css';
import Link from 'next/link';
import Footer from '@/components/Footer';

interface LabAttemptInfo {
  labId: string;
  attemptCount: number;
  maxAttempts: number;
  canResubmit: boolean;
  hasSubmission: boolean;
}

export default function StudentDashboard() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const [labs, setLabs] = useState<Lab[]>([]);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [attemptInfo, setAttemptInfo] = useState<Record<string, LabAttemptInfo>>({});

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

  // Fetch attempt info for all labs
  useEffect(() => {
    if (!user || labs.length === 0) return;

    const fetchAllAttempts = async () => {
      const infos: Record<string, LabAttemptInfo> = {};
      
      await Promise.all(
        labs.map(async (lab) => {
          try {
            const res = await fetch(`/api/grade/submission/${lab.id}/${user.id}`);
            if (res.ok) {
              const data = await res.json();
              infos[lab.id] = {
                labId: lab.id,
                attemptCount: data.submission?.attempt_count || 0,
                maxAttempts: data.maxAttempts || 2,
                canResubmit: data.canResubmit !== false,
                hasSubmission: !!data.submission
              };
            }
          } catch (err) {
            console.warn(`Failed to fetch attempt info for ${lab.id}:`, err);
          }
        })
      );
      
      setAttemptInfo(infos);
    };

    fetchAllAttempts();
  }, [user, labs]);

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
          const attempts = attemptInfo[lab.id];
          
          return (
            <div key={lab.id} className={styles.card}>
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
                {attempts && attempts.hasSubmission && (
                  <div className={styles.attemptBadge}>
                    <strong>Attempts:</strong> {attempts.attemptCount} of {attempts.maxAttempts}
                    {attempts.canResubmit ? (
                      <span className={styles.attemptsRemaining}>
                        ({attempts.maxAttempts - attempts.attemptCount} left)
                      </span>
                    ) : (
                      <span className={styles.attemptsExhausted}>(Max reached)</span>
                    )}
                  </div>
                )}
              </div>
              <div className={styles.cardFooter}>
                <Link href={`/student/lab/${lab.id}`} className={styles.actionBtn}>
                   {status === 'submitted' ? 'View Submission' : 'Start / Continue'} →
                </Link>
                {attempts?.hasSubmission && (
                  <Link href={`/student/lab/${lab.id}`} className={styles.secondaryBtn}>
                    Load Last Attempt
                  </Link>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <Footer />
    </div>
  );
}
