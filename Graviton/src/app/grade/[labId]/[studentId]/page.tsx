'use client';

import { use, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { WhiteboardField } from '@/components/WhiteboardField';
import { useAuth } from '@/lib/AuthContext';
import { RubricDefinition } from '@/lib/admin/types';
import {
  AnswerKey,
  Lab,
  LabField,
  SubmissionSectionGrade,
} from '@/lib/types';
import styles from './grade.module.css';

interface PageProps {
  params: Promise<{ labId: string; studentId: string }>;
}

interface SubmissionDetail {
  id: string;
  labId: string;
  studentId: string;
  studentName: string;
  section: string | null;
  answers: Record<string, unknown>;
  status: 'draft' | 'submitted' | 'graded';
  attemptCount: number;
  totalScore: number | null;
  maxScore: number | null;
  feedback: string | null;
  sectionGrades: SubmissionSectionGrade[];
}

interface SectionGradeFormState {
  sectionId: string;
  title: string;
  score: string;
  maxScore: number;
  comment: string;
}

function getScalarValue(value: unknown) {
  if (typeof value === 'string' || typeof value === 'number') {
    return String(value);
  }

  return '';
}

function renderFieldValue(field: LabField, answers: Record<string, unknown>) {
  if (field.type === 'content') {
    return <div className={styles.contentBlock}>{field.label}</div>;
  }

  if (field.type === 'textarea') {
    return <div className={styles.textBlock}>{getScalarValue(answers[field.id]) || 'No response provided.'}</div>;
  }

  if (field.type === 'whiteboard') {
    return (
      <WhiteboardField
        value={answers[field.id]}
        onChange={() => {}}
        readOnly
        helperText={field.helperText}
        explanationLabel={field.explanationLabel}
        explanationPlaceholder={field.explanationPlaceholder}
        height={field.whiteboardHeight}
      />
    );
  }

  if (field.type === 'table' && field.tableConfig) {
    return (
      <div className={styles.tableWrapper}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>{field.tableConfig.rowHeader || ''}</th>
              {field.tableConfig.columns.map((column) => (
                <th key={column}>{column}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {field.tableConfig.rows.map((rowLabel, rowIndex) => (
              <tr key={rowLabel}>
                <td className={styles.rowLabel}>{rowLabel}</td>
                {field.tableConfig?.columns.map((column, columnIndex) => (
                  <td key={`${column}-${columnIndex}`}>
                    {getScalarValue(answers[`${field.id}_${rowIndex}_${columnIndex}`]) || '-'}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <div className={styles.scalarBlock}>
      {getScalarValue(answers[field.id]) || 'No response provided.'}
      {field.suffix ? <span className={styles.suffix}>{field.suffix}</span> : null}
    </div>
  );
}

export default function GradePage({ params }: PageProps) {
  const { labId, studentId } = use(params);
  const { user, isLoading } = useAuth();
  const router = useRouter();

  const [worksheet, setWorksheet] = useState<Lab | null>(null);
  const [rubric, setRubric] = useState<RubricDefinition | null>(null);
  const [answerKey, setAnswerKey] = useState<AnswerKey | null>(null);
  const [submission, setSubmission] = useState<SubmissionDetail | null>(null);
  const [sectionGrades, setSectionGrades] = useState<SectionGradeFormState[]>([]);
  const [overallFeedback, setOverallFeedback] = useState('');
  const [loadError, setLoadError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');

  useEffect(() => {
    if (!isLoading && (!user || (user.role !== 'ta' && user.role !== 'professor'))) {
      router.push('/');
    }
  }, [isLoading, router, user]);

  useEffect(() => {
    if (!user || (user.role !== 'ta' && user.role !== 'professor')) {
      return;
    }

    fetch(`/api/grade/submission/${labId}/${studentId}`)
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.error || 'Unable to load submission.');
        }

        if (!data.submission) {
          throw new Error('Submission not found.');
        }

        const nextWorksheet = (data.worksheet || null) as Lab | null;
        const nextRubric = (data.rubric || null) as RubricDefinition | null;
        const nextSubmission = data.submission as SubmissionDetail;
        const existingGrades = nextSubmission.sectionGrades || [];
        const nextSectionGrades = (nextRubric?.sections || nextWorksheet?.sections || []).map((section) => {
          const rubricSection = nextRubric?.sections.find((item) => item.id === section.id);
          const savedGrade = existingGrades.find((item) => item.sectionId === section.id);

          return {
            sectionId: section.id,
            title: rubricSection?.title || section.title,
            score: savedGrade ? String(savedGrade.score) : '0',
            maxScore: rubricSection?.pointsPossible || savedGrade?.totalScore || 0,
            comment: savedGrade?.comment || '',
          };
        });

        setWorksheet(nextWorksheet);
        setRubric(nextRubric);
        setAnswerKey((data.answerKey || null) as AnswerKey | null);
        setSubmission(nextSubmission);
        setSectionGrades(nextSectionGrades);
        setOverallFeedback(nextSubmission.feedback || '');
        setLoadError('');
      })
      .catch((error) => {
        console.error('[Grade Page] Failed to load submission:', error);
        setLoadError(error instanceof Error ? error.message : 'Unable to load submission.');
      });
  }, [labId, studentId, user]);

  const totalScore = useMemo(
    () => Math.round(sectionGrades.reduce((sum, grade) => sum + (Number(grade.score) || 0), 0) * 100) / 100,
    [sectionGrades],
  );

  const handleSectionScoreChange = (sectionId: string, nextScore: string) => {
    setSectionGrades((current) =>
      current.map((section) => (section.sectionId === sectionId ? { ...section, score: nextScore } : section)),
    );
  };

  const handleSectionCommentChange = (sectionId: string, nextComment: string) => {
    setSectionGrades((current) =>
      current.map((section) => (section.sectionId === sectionId ? { ...section, comment: nextComment } : section)),
    );
  };

  const handleSave = async () => {
    if (!submission) {
      return;
    }

    setIsSaving(true);
    setSaveMessage('');

    try {
      const response = await fetch(`/api/grade/submission/${labId}/${studentId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sectionGrades: sectionGrades.map((section) => ({
            sectionId: section.sectionId,
            score: Number(section.score || 0),
            comment: section.comment,
          })),
          overallFeedback,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Unable to save grade.');
      }

      const nextSubmission = data.submission as SubmissionDetail;
      setSubmission(nextSubmission);
      setOverallFeedback(nextSubmission.feedback || '');
      setSectionGrades((current) =>
        current.map((section) => {
          const saved = nextSubmission.sectionGrades.find((item) => item.sectionId === section.sectionId);
          return saved
            ? { ...section, score: String(saved.score), comment: saved.comment, maxScore: saved.totalScore }
            : section;
        }),
      );
      setSaveMessage('Grade saved to the website.');
    } catch (error) {
      setSaveMessage(error instanceof Error ? error.message : 'Unable to save grade.');
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading || !user) {
    return null;
  }

  if (loadError) {
    return <div className={styles.page}><div className={styles.errorBanner}>{loadError}</div></div>;
  }

  if (!worksheet || !submission) {
    return <div className={styles.page}><div className={styles.loadingState}>Loading submission…</div></div>;
  }

  const dashboardHref = user.role === 'professor' ? '/professor' : '/ta';

  return (
    <div className={styles.page}>
      <Link href={dashboardHref} className={styles.backLink}>← Back to review queue</Link>

      <div className={styles.header}>
        <div>
          <span className={styles.eyebrow}>Quick grader</span>
          <h1 className={styles.title}>{worksheet.title}</h1>
          <p className={styles.subtitle}>
            {submission.studentName} · Section {submission.section || 'Unassigned'} · Attempt {submission.attemptCount}
          </p>
        </div>
        <div className={styles.headerMeta}>
          <span className={styles.metaChip}>Status: {submission.status}</span>
          <span className={styles.metaChip}>
            Saved total: {submission.totalScore ?? '-'}{submission.maxScore ? ` / ${submission.maxScore}` : ''}
          </span>
        </div>
      </div>

      <div className={styles.layout}>
        <div className={styles.mainColumn}>
          {worksheet.sections.map((section) => {
            const rubricSection = rubric?.sections.find((item) => item.id === section.id) || null;
            const answerKeySection = answerKey?.sections.find((item) => item.sectionId === section.id) || null;

            return (
              <section key={section.id} className={styles.sectionCard}>
                <div className={styles.sectionHeader}>
                  <div>
                    <h2 className={styles.sectionTitle}>{section.title}</h2>
                    {section.description ? <p className={styles.sectionDescription}>{section.description}</p> : null}
                  </div>
                  {rubricSection ? (
                    <span className={styles.pointsBadge}>{rubricSection.pointsPossible} pts</span>
                  ) : null}
                </div>

                {section.fields.map((field) => (
                  <div key={field.id} className={styles.fieldBlock}>
                    {field.type !== 'content' ? <label className={styles.fieldLabel}>{field.label}</label> : null}
                    {renderFieldValue(field, submission.answers)}
                  </div>
                ))}

                {answerKeySection ? (
                  <div className={styles.answerKeyInline}>
                    <strong>Answer key note:</strong> {answerKeySection.summary}
                  </div>
                ) : null}
              </section>
            );
          })}
        </div>

        <aside className={styles.rail}>
          {sectionGrades.map((section) => {
            const rubricSection = rubric?.sections.find((item) => item.id === section.sectionId);
            const answerKeySection = answerKey?.sections.find((item) => item.sectionId === section.sectionId);

            return (
              <div key={section.sectionId} className={styles.railCard}>
                <div className={styles.railCardHeader}>
                  <h3>{section.title}</h3>
                  <span>{section.maxScore} pts</span>
                </div>

                {rubricSection?.generatedDescription ? (
                  <div className={styles.guidanceBlock}>
                    {rubricSection.generatedDescription.split('\n').filter(Boolean).map((line) => (
                      <div key={line} className={styles.guidanceLine}>{line}</div>
                    ))}
                  </div>
                ) : null}

                {answerKeySection ? (
                  <div className={styles.answerKeyBlock}>
                    <div className={styles.answerKeyTitle}>Answer key</div>
                    <p className={styles.answerKeySummary}>{answerKeySection.summary}</p>
                    <div className={styles.answerKeyList}>
                      {answerKeySection.fieldReferences.map((reference) => (
                        <div key={reference.fieldId} className={styles.answerKeyItem}>
                          <strong>{reference.fieldId}</strong>: {reference.expected}
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}

                <div className={styles.gradeField}>
                  <label className={styles.gradeLabel}>Score</label>
                  <input
                    type="number"
                    min="0"
                    max={section.maxScore}
                    step="0.5"
                    className={styles.scoreInput}
                    value={section.score}
                    onChange={(event) => handleSectionScoreChange(section.sectionId, event.target.value)}
                  />
                </div>

                <div className={styles.gradeField}>
                  <label className={styles.gradeLabel}>Section comment</label>
                  <textarea
                    className={styles.commentInput}
                    value={section.comment}
                    onChange={(event) => handleSectionCommentChange(section.sectionId, event.target.value)}
                    placeholder="Explain any deductions or key feedback."
                  />
                </div>
              </div>
            );
          })}

          <div className={styles.railCard}>
            <div className={styles.totalRow}>
              <span>Total</span>
              <strong>
                {totalScore}
                {submission.maxScore ? ` / ${submission.maxScore}` : ''}
              </strong>
            </div>

            <div className={styles.gradeField}>
              <label className={styles.gradeLabel}>Overall feedback</label>
              <textarea
                className={styles.overallInput}
                value={overallFeedback}
                onChange={(event) => setOverallFeedback(event.target.value)}
                placeholder="Optional overall summary for the student."
              />
            </div>

            <button className={styles.saveButton} disabled={isSaving} onClick={handleSave}>
              {isSaving ? 'Saving…' : 'Save grade'}
            </button>

            {saveMessage ? (
              <div className={saveMessage.includes('saved') ? styles.successBanner : styles.errorBanner}>
                {saveMessage}
              </div>
            ) : null}
          </div>
        </aside>
      </div>
    </div>
  );
}
