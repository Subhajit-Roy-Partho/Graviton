'use client';

import { useEffect, useState, use } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/lib/AuthContext';
import { WhiteboardField } from '@/components/WhiteboardField';
import { Store } from '@/lib/store';
import { Lab, Submission } from '@/lib/types';
import styles from '@/app/student/lab/lab.module.css'; // Reuse lab styles for consistency

interface PageProps {
  params: Promise<{ labId: string; studentId: string }>;
}

export default function GradePage({ params }: PageProps) {
  const { labId, studentId } = use(params);
  const { user, isLoading } = useAuth();
  const router = useRouter();
  
  const [lab, setLab] = useState<Lab | null>(null);
  const [submission, setSubmission] = useState<Submission | null>(null);
  const [score, setScore] = useState<number | ''>('');
  const [feedback, setFeedback] = useState('');

  useEffect(() => {
    if (!isLoading && (!user || (user.role !== 'ta' && user.role !== 'professor'))) {
      router.push('/');
      return;
    }
  }, [user, isLoading, router]);


  useEffect(() => {
    fetch(`/api/labs/${labId}`)
      .then(async (res) => {
        if (!res.ok) {
          throw new Error('Lab not found');
        }
        return res.json();
      })
      .then((data) => {
        if (data?.worksheet) {
          setLab(data.worksheet);
        }
      })
      .catch((error) => {
        console.warn('[Grade Page] Falling back to local lab structure:', error);
        const fallback = Store.getLab(labId);
        if (fallback) {
          setLab(fallback);
        }
      });

    const subData = Store.getSubmission(labId, studentId);

    if (subData) {
      setSubmission(subData);
      setScore(subData.score !== undefined ? subData.score : '');
      setFeedback(subData.feedback || '');
    }
  }, [labId, studentId]);

  const handleSaveGrade = async () => {
    if (!submission) return;
    
    const updated: Submission = {
      ...submission,
      score: typeof score === 'number' ? score : undefined,
      feedback: feedback,
      status: 'graded'
    };
    
    await Store.saveSubmission(updated);
    router.back();
  };

  if (!lab || !submission) return <div className="container">Loading or not found...</div>;

  return (
    <div className={styles.container}>
      <Link href="#" onClick={() => router.back()} className={styles.backLink}>← Back</Link>
      
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h1 className={styles.title}>Grading: {submission.studentName}</h1>
      </div>

      <div className={styles.section} style={{ borderColor: 'var(--primary)' }}>
        <h2 className={styles.sectionTitle}>Grading Control</h2>
        <div className={styles.fieldGroup}>
          <label className={styles.label}>Total Score (0-100)</label>
          <input 
            type="number" 
            className={styles.input} 
            value={score} 
            onChange={e => setScore(Number(e.target.value))}
            style={{ maxWidth: '200px' }}
          />
        </div>
        <div className={styles.fieldGroup}>
          <label className={styles.label}>Feedback / Comments</label>
          <textarea 
            className={`${styles.input} ${styles.textarea}`}
            value={feedback}
            onChange={e => setFeedback(e.target.value)}
          />
        </div>
        <button className={styles.btnSubmit} onClick={handleSaveGrade}>
          Save Grade
        </button>
      </div>
      
      {lab.sections.map(section => (
        <div key={section.id} className={styles.section}>
          <div className={styles.sectionHeader}>
            <h2 className={styles.sectionTitle}>{section.title}</h2>
          </div>

          {section.fields.map(field => {
            const val = submission.answers[field.id];
            const displayValue = typeof val === 'string' || typeof val === 'number' ? String(val) : '';
            // Check for shared data overrides logic if needed, but for grading we usually look at what was submitted or current state.
            // For now just show answer.
            
            return (
              <div key={field.id} className={styles.fieldGroup}>
                <label className={styles.label}>{field.label}</label>
                <div className={styles.inputWrapper}>
                  {field.type === 'textarea' ? (
                    <div className={styles.input} style={{ minHeight: '100px', whiteSpace: 'pre-wrap' }}>
                      {displayValue}
                    </div>
                  ) : field.type === 'whiteboard' ? (
                    <WhiteboardField
                      value={val}
                      onChange={() => {}}
                      readOnly
                      helperText={field.helperText}
                      explanationLabel={field.explanationLabel}
                      explanationPlaceholder={field.explanationPlaceholder}
                      height={field.whiteboardHeight}
                    />
                  ) : (
                    <div className={styles.input}>
                      {displayValue} {field.suffix && <span style={{color: 'var(--text-muted)'}}>{field.suffix}</span>}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
