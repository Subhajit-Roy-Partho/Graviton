'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/AuthContext';
import { Store } from '@/lib/store';
import { Lab } from '@/lib/types';
import styles from '@/app/dashboard.module.css';
import Link from 'next/link';

interface LabAttemptInfo {
  labId: string;
  attemptCount: number;
  maxAttempts: number;
  canResubmit: boolean;
  hasSubmission: boolean;
  status?: 'draft' | 'submitted' | 'graded';
  totalScore?: number | null;
  maxScore?: number | null;
  feedback?: string | null;
}

const LAB_CARD_DESCRIPTIONS: Record<string, string> = {
  'lab-01': 'Estimate and measure a table\'s dimensions, analyze uncertainty, and compare experimental area results using statistical tools and error propagation.',
  'lab-02': 'Study constant velocity, constant acceleration, and free-fall motion by interpreting position and velocity graphs and relating them to equations of motion.',
  'lab-05': 'Investigate collisions to test conservation of momentum, compare elastic and inelastic interactions, and explain changes in kinetic energy.',
  'lab-06': 'Explore how pendulum period depends on mass, amplitude, and length, then use your data to calculate gravitational acceleration and estimate Earth\'s mass.',
  'lab-07': 'Examine Hooke\'s Law by measuring force-displacement behavior for springs in different configurations and comparing linear spring behavior with a rubber band.',
  'lab-08': 'Apply Archimedes\' principle to calculate buoyant force, determine density from displaced fluid, and compare predicted and measured submerged-mass results.',
  'lab-09': 'Analyze traveling and standing waves on a string by measuring wave speed, resonance patterns, and how frequency changes with tension and wavelength.',
  'lab-10': 'Measure wavelengths and use resonance data from tuning forks to calculate the speed of sound, estimate uncertainty, and compare with the reference value.'
};

function getLabDescription(lab: Lab) {
  return LAB_CARD_DESCRIPTIONS[lab.id] ?? `Complete ${lab.title} and review your results, feedback, and submission status from this dashboard.`;
}

export default function StudentDashboard() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const [attemptInfo, setAttemptInfo] = useState<Record<string, LabAttemptInfo>>({});
  const [labs, setLabs] = useState<Lab[]>([]);

  useEffect(() => {
    if (!isLoading && (!user || user.role !== 'student')) {
      router.push('/');
      return;
    }
  }, [user, isLoading, router]);

  useEffect(() => {
    if (!user) return;

    fetch('/api/labs')
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.error || 'Unable to load labs.');
        }
        setLabs(data.labs || []);
      })
      .catch((error) => {
        console.warn('[Student Dashboard] Falling back to local labs:', error);
        setLabs(Store.getLabs());
      });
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
                attemptCount: data.submission?.attemptCount ?? data.submission?.attempt_count ?? 0,
                maxAttempts: data.maxAttempts ?? 0,
                canResubmit: data.canResubmit !== false,
                hasSubmission: !!data.submission,
                status: data.submission?.status,
                totalScore: data.submission?.totalScore ?? null,
                maxScore: data.submission?.maxScore ?? null,
                feedback: data.submission?.feedback ?? null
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

  const gradedCount = labs.filter((lab) => attemptInfo[lab.id]?.status === 'graded').length;
  const submittedCount = labs.filter((lab) => attemptInfo[lab.id]?.status === 'submitted').length;
  const draftCount = labs.filter((lab) => attemptInfo[lab.id]?.status === 'draft').length;

  return (
    <div className={styles.dashboard}>
      <section className={styles.hero}>
        <div className={styles.heroPanel}>
          <span className={styles.eyebrow}>Student workspace</span>
          <h1 className={styles.title}>Lab progress for Section {user.section}</h1>
          <p className={styles.subtitle}>
            Open worksheets, check submission status, and review feedback from one place.
          </p>
          <div className={styles.metaTagRow}>
            <span className={styles.metaTag}>{labs.length} total labs</span>
            <span className={styles.metaTag}>{submittedCount} awaiting review</span>
            <span className={styles.metaTag}>{gradedCount} graded</span>
          </div>
        </div>

        <aside className={styles.metricPanel}>
          <p className={styles.metricPanelTitle}>Snapshot</p>
          <div className={styles.metricList}>
            <div className={styles.metric}>
              <span className={styles.metricValue}>{gradedCount}</span>
              <span className={styles.metricLabel}>Labs graded</span>
            </div>
            <div className={styles.metric}>
              <span className={styles.metricValue}>{submittedCount + draftCount}</span>
              <span className={styles.metricLabel}>Labs in motion</span>
            </div>
            <div className={styles.metric}>
              <span className={styles.metricValue}>{Math.max(labs.length - gradedCount, 0)}</span>
              <span className={styles.metricLabel}>Still to complete</span>
            </div>
          </div>
        </aside>
      </section>

      <div className={styles.grid}>
        {labs.map(lab => {
          const attempts = attemptInfo[lab.id];
          const status = attempts?.status || 'new';
          
          return (
            <div key={lab.id} className={styles.card}>
              <div className={styles.cardHeader}>
                <div>
                  <span className={styles.labTitle}>{lab.title}</span>
                  <span className={styles.labMeta}>{lab.id}</span>
                </div>
                <span className={`${styles.status} ${
                  status === 'graded' ? styles.statusGraded :
                  status === 'submitted' ? styles.statusSubmitted : 
                  status === 'draft' ? styles.statusDraft : styles.statusNew
                }`}>
                  {status}
                </span>
              </div>
              <div className={styles.cardBody}>
                {getLabDescription(lab)}
                {attempts?.totalScore !== undefined && attempts?.totalScore !== null && (
                  <div className={styles.scoreBox}>
                    Total Score: <strong>{attempts.totalScore}{attempts.maxScore ? ` / ${attempts.maxScore}` : ''}</strong>
                  </div>
                )}
                {attempts?.feedback && attempts.feedback.trim() !== '' && (
                  <div className={styles.commentBox}>
                    <strong>Comments:</strong> {attempts.feedback}
                  </div>
                )}
                {attempts && attempts.hasSubmission && (
                  <div className={styles.attemptBadge}>
                    <strong>Attempts:</strong> {attempts.maxAttempts === 0 ? `${attempts.attemptCount} used` : `${attempts.attemptCount} of ${attempts.maxAttempts}`}
                    {attempts.canResubmit ? (
                      attempts.maxAttempts === 0 ? (
                        <span className={styles.attemptsRemaining}>(unlimited)</span>
                      ) : (
                        <span className={styles.attemptsRemaining}>
                          ({Math.max(attempts.maxAttempts - attempts.attemptCount, 0)} left)
                        </span>
                      )
                    ) : (
                      <span className={styles.attemptsExhausted}>(Max reached)</span>
                    )}
                  </div>
                )}
              </div>
              <div className={styles.cardFooter}>
                <Link href={`/student/lab/${lab.id}`} className={styles.actionBtn}>
                   {status === 'submitted' || status === 'graded' ? 'View submission' : 'Open worksheet'}
                </Link>
                {attempts?.hasSubmission && (
                  <Link href={`/student/lab/${lab.id}`} className={styles.secondaryBtn}>
                    Load last attempt
                  </Link>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
