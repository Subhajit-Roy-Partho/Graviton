'use client';

import { useEffect, useState, useRef, use } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/lib/AuthContext';
import { Store } from '@/lib/store';
import { Lab, Submission } from '@/lib/types';
import { useAcademicIntegrity } from '@/hooks/useAcademicIntegrity';
import styles from '../lab.module.css';

interface PageProps {
  params: Promise<{ id: string }>;
}

export default function LabPage({ params }: PageProps) {
  useAcademicIntegrity();

  // Unwrap params using React.use()
  const { id } = use(params);

  const { user, isLoading } = useAuth();
  const router = useRouter();
  
  const [lab, setLab] = useState<Lab | null>(null);
  const [submission, setSubmission] = useState<Submission | null>(null);
  const [answers, setAnswers] = useState<Record<string, any>>({});
  const [sharedData, setSharedData] = useState<Record<string, any>>({});
  const [isSaving, setIsSaving] = useState(false);

  // Load Lab Data
  useEffect(() => {
    if (!user) return;
    
    const labData = Store.getLab(id);
    if (!labData) {
      router.push('/student');
      return;
    }
    setLab(labData);

    // Initial load of submission
    const existingSub = Store.getSubmission(id, user.id);
    if (existingSub) {
      setSubmission(existingSub);
      setAnswers(existingSub.answers || {});
    }

    // Initial load of shared data
    if (user.section) {
      const shared = Store.getSharedData(id, user.section);
      setSharedData(shared);
    }

  }, [id, user, router]);

  // Shared Data Sync (Real-time across tabs)
  useEffect(() => {
    if (!user?.section) return;
    
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === 'graviton_shared_data') {
        const shared = Store.getSharedData(id, user.section!);
        setSharedData(shared);
      }
    };
    
    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, [id, user]);

  const handleInputChange = (fieldId: string, value: any, isShared: boolean) => {
    if (isShared && user?.section) {
      // Update local state immediately
      const newShared = { ...sharedData, [fieldId]: value };
      setSharedData(newShared);
      // Persist to store (triggers storage event for others)
      Store.updateSharedData(id, user.section, { [fieldId]: value });
    } else {
      setAnswers(prev => ({ ...prev, [fieldId]: value }));
    }
  };

  const save = async (status: 'draft' | 'submitted' = 'draft') => {
    if (!user || !lab) return;
    setIsSaving(true);
    
    const sub: Submission = {
      labId: lab.id,
      studentId: user.id,
      studentName: user.name,
      section: user.section || 'Unassigned',
      answers: answers,
      status: status,
      score: submission?.score // preserve score if exists
    };

    await Store.saveSubmission(sub);
    setSubmission(sub);
    setIsSaving(false);

    if (status === 'submitted') {
      router.push('/student');
    }
  };

  if (isLoading || !lab || !user) return null;

  const isReadOnly = submission?.status === 'submitted';

  return (
    <div className={styles.container}>
      <Link href="/student" className={styles.backLink}>← Back to Dashboard</Link>
      
      <h1 className={styles.title}>{lab.title}</h1>
      
      {lab.sections.map(section => (
        <div key={section.id} className={styles.section}>
          <div className={styles.sectionHeader}>
            <h2 className={styles.sectionTitle}>
              {section.title}
              {section.isSharedData && <span className={styles.sharedBadge}>SHARED GROUP DATA</span>}
            </h2>
            {section.description && <p className={styles.sectionDesc}>{section.description}</p>}
          </div>

          {section.fields.map(field => {
            const isShared = !!section.isSharedData;
            const value = isShared ? (sharedData[field.id] || '') : (answers[field.id] || '');
            
            return (
              <div key={field.id} className={styles.fieldGroup}>
                <label className={styles.label}>{field.label}</label>
                <div className={styles.inputWrapper}>
                  {field.type === 'textarea' ? (
                    <textarea 
                      className={`${styles.input} ${styles.textarea}`}
                      value={value}
                      onChange={e => handleInputChange(field.id, e.target.value, isShared)}
                      disabled={isReadOnly}
                      placeholder={field.placeholder}
                    /> 
                  ) : (
                    <input 
                      type={field.type === 'number' ? 'number' : 'text'}
                      className={styles.input}
                      value={value}
                      onChange={e => handleInputChange(field.id, e.target.value, isShared)}
                      disabled={isReadOnly}
                      placeholder={field.placeholder}
                    />
                  )}
                  {field.suffix && <span className={styles.suffix}>{field.suffix}</span>}
                </div>
              </div>
            );
          })}
        </div>
      ))}

      <div className={styles.actionBar}>
        <div className={styles.actionContent}>
          <span className={styles.statusText}>
            Status: <strong>{submission?.status || 'New'}</strong> 
            {isSaving && ' (Saving...)'}
          </span>
          
          {!isReadOnly && (
            <div className={styles.buttons}>
              <button className={styles.btnSave} onClick={() => save('draft')}>
                Save Draft
              </button>
              <button className={styles.btnSubmit} onClick={() => save('submitted')}>
                Submit Final
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
