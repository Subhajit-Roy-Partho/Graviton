'use client';

import { use, useEffect, useEffectEvent, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/lib/AuthContext';
import { Store } from '@/lib/store';
import { Lab, Submission } from '@/lib/types';
import { useAcademicIntegrity } from '@/hooks/useAcademicIntegrity';
import { MathToolbar } from '@/components/MathToolbar';
import { WhiteboardField } from '@/components/WhiteboardField';
import { SubmissionService } from '@/lib/submissionService';
import { PDFService } from '@/lib/pdfService';
import { normalizeWhiteboardAnswer } from '@/lib/whiteboard';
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
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [sharedData, setSharedData] = useState<Record<string, unknown>>({});
  const [isSaving, setIsSaving] = useState(false);
  
  // Resubmission tracking
  const [attemptCount, setAttemptCount] = useState(0);
  const [maxAttempts, setMaxAttempts] = useState(0);
  const [canResubmit, setCanResubmit] = useState(true);
  const [syncStatus, setSyncStatus] = useState<string>(''); // 'Synced', 'Offline', ''

  // Track which field was last focused to insert symbols
  const [focusedField, setFocusedField] = useState<{id: string, isShared: boolean} | null>(null);
  const hydratedAnswersSignatureRef = useRef<string | null>(null);
  const lastAutosavedSignatureRef = useRef<string | null>(null);



  // const fileInputRef = useRef<HTMLInputElement>(null); // Removed for security

  // Load Lab Data
  useEffect(() => {
    if (!user) return;

    fetch(`/api/labs/${id}`)
      .then(async (res) => {
        if (!res.ok) {
          throw new Error('Lab not found');
        }
        return res.json();
      })
      .then((data) => {
        setLab(data.worksheet);
      })
      .catch((error) => {
        console.warn('[Lab] Failed to fetch published lab, using local store:', error);
        const fallbackLab = Store.getLab(id);
        if (!fallbackLab) {
          router.push('/student');
          return;
        }
        setLab(fallbackLab);
      });

    // Fetch submission from backend (for Load Last Attempt functionality)
    fetch(`/api/grade/submission/${id}/${user.id}`)
      .then(res => res.ok ? res.json() : null)
      .then(data => {
        if (data?.submission) {
          setSubmission(data.submission);
          setAnswers(data.submission.answers || {});
          hydratedAnswersSignatureRef.current = JSON.stringify(data.submission.answers || {});
          lastAutosavedSignatureRef.current = hydratedAnswersSignatureRef.current;
          setAttemptCount(data.submission.attemptCount || 0);
          setMaxAttempts(data.maxAttempts ?? 0);
          setCanResubmit(data.canResubmit !== false);
        } else {
          const existingSub = Store.getSubmission(id, user.id);
          if (existingSub) {
            setSubmission(existingSub);
            setAnswers(existingSub.answers || {});
            hydratedAnswersSignatureRef.current = JSON.stringify(existingSub.answers || {});
            lastAutosavedSignatureRef.current = hydratedAnswersSignatureRef.current;
          }
        }
      })
      .catch(err => {
        console.warn('[Lab] Failed to fetch from backend, using local store:', err);
        const existingSub = Store.getSubmission(id, user.id);
        if (existingSub) {
          setSubmission(existingSub);
          setAnswers(existingSub.answers || {});
          hydratedAnswersSignatureRef.current = JSON.stringify(existingSub.answers || {});
          lastAutosavedSignatureRef.current = hydratedAnswersSignatureRef.current;
        }
      });

    // Initial load of shared data
    if (user.section) {
      const shared = Store.getSharedData(id, user.section);
      setSharedData(shared);
    }

  }, [id, user, router]);

  // Sync attempt count from backend (removed - already done above)
  // useEffect(() => {
  //   if (!user || !id) return;
  //   
  //   fetch(`/api/grade/submission/${id}/${user.id}`)
  //     .then(res => res.ok ? res.json() : null)
  //     .then(data => {
  //       if (data) {
  //         setAttemptCount(data.submission?.attempt_count || 0);
  //         setMaxAttempts(data.maxAttempts || 2);
  //         setCanResubmit(data.canResubmit !== false);
  //       }
  //     })
  //     .catch(err => console.warn('[Lab] Failed to fetch attempt count:', err));
  // }, [id, user]);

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

  // Auto-calculate Mean and Std Dev for Lab 2 Experiment 3
  useEffect(() => {
    if (lab?.id !== 'lab-02') return;

    // Collect values from table
    const values: number[] = [];
    for (let i = 0; i < 5; i++) {
        // Table ID is exp3_table_trials, row i, col 0
        const val = parseFloat(String(answers[`exp3_table_trials_${i}_0`] || ''));
        if (!isNaN(val)) {
            values.push(val);
        }
    }

    if (values.length > 0) {
        // Calculate Mean
        const sum = values.reduce((a, b) => a + b, 0);
        const mean = sum / values.length;

        // Calculate Std Dev (Sample)
        let stdDev = 0;
        if (values.length > 1) {
            const variance = values.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / (values.length - 1);
            stdDev = Math.sqrt(variance);
        }

        // Update state if different
        setAnswers(prev => {
            const newMean = mean.toFixed(3);
            const newStd = stdDev.toFixed(3);
            
            if (prev.exp3_g_mean === newMean && prev.exp3_g_std_dev === newStd) {
                return prev;
            }

            return {
                ...prev,
                exp3_g_mean: newMean,
                exp3_g_std_dev: newStd
            };
        });
    }
  }, [answers, lab]);

  const handleInputChange = (fieldId: string, value: unknown, isShared: boolean) => {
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

  const handleFocus = (fieldId: string, isShared: boolean) => {
    setFocusedField({ id: fieldId, isShared });
  };

  // MATH INPUT HANDLER (Global)
  const handleGlobalInsertSymbol = (symbol: string) => {
    if (!focusedField) return;
    
    const { id, isShared } = focusedField;
    // Determine current value
    const currentVal = isShared ? (sharedData[id] || '') : (answers[id] || '');
    
    // Update
    handleInputChange(id, currentVal + symbol, isShared);
  };

  const handleKeyDown = (e: React.KeyboardEvent, currentVal: string, updateFn: (v: string) => void) => {
      // FAST MODE: Check for space to trigger expansion
      if (e.key === ' ') {
        const expansions: Record<string, string> = {
          // Greek Lowercase
          '\\alpha': 'α', '\\beta': 'β', '\\gamma': 'γ', '\\delta': 'δ', '\\epsilon': 'ε',
          '\\zeta': 'ζ', '\\eta': 'η', '\\theta': 'θ', '\\iota': 'ι', '\\kappa': 'κ',
          '\\lambda': 'λ', '\\mu': 'μ', '\\nu': 'ν', '\\xi': 'ξ', '\\pi': 'π',
          '\\rho': 'ρ', '\\sigma': 'σ', '\\tau': 'τ', '\\upsilon': 'υ', '\\phi': 'φ',
          '\\chi': 'χ', '\\psi': 'ψ', '\\omega': 'ω',
          
          // Greek Uppercase
          '\\Gamma': 'Γ', '\\Delta': 'Δ', '\\Theta': 'Θ', '\\Lambda': 'Λ', '\\Xi': 'Ξ',
          '\\Pi': 'Π', '\\Sigma': 'Σ', '\\Upsilon': 'Υ', '\\Phi': 'Φ', '\\Psi': 'Ψ',
          '\\Omega': 'Ω',

          // Operators
          '\\times': '×', '\\div': '÷', '\\cdot': '·', '\\pm': '±', '\\mp': '∓',
          '\\sqrt': '√', '\\approx': '≈', '\\ne': '≠', '\\le': '≤', '\\ge': '≥',
          '\\propto': '∝', '\\infty': '∞',

          // Logic / Set Theory
          '\\forall': '∀', '\\exists': '∃', '\\in': '∈', '\\notin': '∉',
          '\\subset': '⊂', '\\supset': '⊃', '\\cup': '∪', '\\cap': '∩',
          '\\empty': '∅',

          // Calculus / Tech
          '\\partial': '∂</', '\\nabla': '∇', '\\int': '∫', '\\sum': '∑', '\\prod': '∏',
          '\\deg': '°', '\\angle': '∠', '\\perp': '⊥', '\\parallel': '∥',

          // Arrows
          '\\to': '→', '\\rightarrow': '→', '\\leftarrow': '←', '\\leftrightarrow': '↔',
          '\\implies': '⇒', '\\iff': '⇔',

          // Superscripts/Subscripts shortcuts
          '^2': '²', '^3': '³', '_0': '₀', '_1': '₁', '_2': '₂'
        };

        // Dynamic check for other superscripts/subscripts
        // Check for ^0-9, ^+, ^-
        const supMap: Record<string, string> = {
            '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', 
            '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹',
            '+': '⁺', '-': '⁻'
        };

        // Check if ends with ^[char]
        if (currentVal.length >= 2) {
            const lastTwo = currentVal.slice(-2);
            if (lastTwo.startsWith('^') && supMap[lastTwo[1]]) {
                e.preventDefault();
                const prefix = currentVal.slice(0, -2);
                updateFn(prefix + supMap[lastTwo[1]] + ' ');
                return;
            }
        }

        // Fraction Check (1/2 -> ½)
        const fractions: Record<string, string> = {
            '1/2': '½', '0/3': '↉', '1/3': '⅓', '2/3': '⅔', 
            '1/4': '¼', '3/4': '¾', 
            '1/5': '⅕', '2/5': '⅖', '3/5': '⅗', '4/5': '⅘',
            '1/6': '⅙', '5/6': '⅚', '1/7': '⅐',
            '1/8': '⅛', '3/8': '⅜', '5/8': '⅝', '7/8': '⅞',
            '1/9': '⅑', '1/10': '⅒'
        };

        for (const [frac, char] of Object.entries(fractions)) {
            if (currentVal.endsWith(frac)) {
                // Fix: Ensure it's not preceded by a number (e.g. 23/4 should not become 2¾)
                const preIndex = currentVal.length - frac.length - 1;
                if (preIndex >= 0) {
                    const preChar = currentVal[preIndex];
                    if (/[0-9]/.test(preChar)) {
                        continue; // Skip if part of a larger number
                    }
                }

                e.preventDefault();
                const prefix = currentVal.slice(0, -frac.length);
                updateFn(prefix + char + ' ');
                return;
            }
        }

        // LaTeX MACRO PARSING
        // match \frac{a}{b} at the end
        // Pattern: \\frac\{([^}]+)\}\{([^}]+)\}$
        const fracMatch = currentVal.match(/\\frac\{([^}]+)\}\{([^}]+)\}$/);
        if (fracMatch) {
             e.preventDefault();
             const [fullMatch, num, den] = fracMatch;
             
             // Check if we have a fancy unicode fraction for this?
             // Reconstruct simple fraction string "1/2"
             const simpleFrac = `${num}/${den}`;
             if (fractions[simpleFrac]) {
                 const prefix = currentVal.slice(0, -fullMatch.length);
                 updateFn(prefix + fractions[simpleFrac] + ' ');
             } else {
                 // Fallback to (a)/(b) or just a/b depending on complexity
                 // Simple approach: (num)/(den) if they are complex, else num/den
                 // But user probably just wants a visual separator.
                 // let's do: (num)/(den) to be safe math-wise, or just num/den implies order.
                 // Given the request "Like \frac", let's replace with `num/den` but maybe use the fraction slash?
                 // Let's stick to simple slash for now as it's standard text. 
                 // Or we could try to format it slightly?
                 const prefix = currentVal.slice(0, -fullMatch.length);
                 updateFn(prefix + `(${num})/(${den}) `);
             }
             return;
        }

        // match \sqrt{a}
        const sqrtMatch = currentVal.match(/\\sqrt\{([^}]+)\}$/);
        if (sqrtMatch) {
             e.preventDefault();
             const [fullMatch, arg] = sqrtMatch;
             const prefix = currentVal.slice(0, -fullMatch.length);
             updateFn(prefix + `√(${arg}) `);
             return;
        }

        // Standard Functions
        const functions = [
            'sin', 'cos', 'tan', 'csc', 'sec', 'cot', 
            'arcsin', 'arccos', 'arctan', 
            'sinh', 'cosh', 'tanh',
            'log', 'ln', 'exp', 'det', 'dim', 'lim',
            'min', 'max', 'deg', 'gcd'
        ];
        
        // Add functions to expansions logic dynamically or check here
        for (const func of functions) {
            const key = `\\${func}`;
            if (currentVal.endsWith(key)) {
                 e.preventDefault();
                 const prefix = currentVal.slice(0, -key.length);
                 updateFn(prefix + func + ' '); 
                 return;
            }
        }
        
        // Check if the text *ends* with a key in expansions
        for (const [key, replacement] of Object.entries(expansions)) {
          if (currentVal.endsWith(key)) {
            e.preventDefault();
            const prefix = currentVal.slice(0, -key.length);
            updateFn(prefix + replacement + ' '); // Expand and add the space
            return;
          }
        }
      }
  };

  const getTextInputValue = (value: unknown): string | number => {
    if (typeof value === 'string' || typeof value === 'number') {
      return value;
    }

    return '';
  };

  const isReadOnly = !canResubmit;

  const save = async (status: 'draft' | 'submitted' = 'draft') => {
    if (!user || !lab) return;
    setIsSaving(true);
    setSyncStatus(''); 
    
    // Construct submission object
    const sub: Submission = {
      labId: lab.id,
      studentId: user.id,
      studentName: user.name,
      section: user.section || 'Unassigned',
      answers: answers,
      status: status,
      score: submission?.score,
      totalScore: submission?.totalScore ?? null,
      feedback: submission?.feedback ?? null,
      attemptCount,
      sectionGrades: submission?.sectionGrades ?? []
    };

    // Use Service instead of local Store directly
    const result = await SubmissionService.saveSubmission(sub);
    const answersSignature = JSON.stringify(answers || {});
    
    if (result.synced) {
      setSyncStatus('Saved to Cloud');
    } else {
      setSyncStatus('Saved Locally (Offline)');
    }

    setSubmission(sub);
    hydratedAnswersSignatureRef.current = answersSignature;
    lastAutosavedSignatureRef.current = answersSignature;
    setIsSaving(false);

    // Refresh attempt count from backend if submission was successful
    if (result.synced && status === 'submitted') {
      fetch(`/api/grade/submission/${lab.id}/${user.id}`)
        .then(res => res.ok ? res.json() : null)
        .then(data => {
          if (data) {
            setSubmission(data.submission || sub);
            setAttemptCount(data.submission?.attemptCount || 0);
            setMaxAttempts(data.maxAttempts ?? 0);
            setCanResubmit(data.canResubmit !== false);
          }
        })
        .catch(err => console.warn('[Lab] Failed to refresh attempt count:', err));
    }

    if (status === 'submitted') {
      router.push('/student');
    }
  };

  const queueAutosave = useEffectEvent(() => {
    console.log('Autosaving...');
    lastAutosavedSignatureRef.current = JSON.stringify(answers || {});
    save('draft');
  });

  // Autosave Logic
  useEffect(() => {
    if (!lab || !user || isReadOnly) return;

    // Don't autosave if empty or initially loading
    if (Object.keys(answers).length === 0) return;
    const answersSignature = JSON.stringify(answers || {});

    if (hydratedAnswersSignatureRef.current === answersSignature) {
      return;
    }

    if (lastAutosavedSignatureRef.current === answersSignature) {
      return;
    }

    const timeoutId = setTimeout(() => {
        // Keep drafts in sync without overwriting a freshly loaded submission.
        queueAutosave();
    }, 2000); // 2 second debounce

    return () => clearTimeout(timeoutId);
  }, [answers, isReadOnly, lab, user]); // Re-run when answers change

  const handleDownloadPDF = async () => {
    if (!lab || !user) return;
    
    // Create a temporary submission object even if not saved yet
    const currentSubmission: Submission = {
        labId: lab.id,
        studentId: user.id,
        studentName: user.name,
        section: user.section || 'Unassigned',
        answers: answers,
        status: submission?.status || 'draft',
        score: submission?.score,
        totalScore: submission?.totalScore ?? null,
        feedback: submission?.feedback ?? null,
        sectionGrades: submission?.sectionGrades ?? []
    };

    await PDFService.generateLabPDF(lab, currentSubmission, user);
  };


  if (isLoading || !lab || !user) return null;

  return (
    <div className={styles.pageLayout}>
      <div className={styles.mainContent}>
        <Link href="/student" className={styles.backLink}>← Back to Dashboard</Link>
        
        <h1 className={styles.title}>{lab.title}</h1>

        {submission?.status === 'graded' && submission.totalScore !== null && submission.totalScore !== undefined ? (
          <div className={styles.overallGradeCard}>
            <div className={styles.overallGradeHeader}>
              <span>Overall feedback</span>
              <span className={styles.sectionScorePill}>
                {submission.totalScore}
                {submission.maxScore ? ` / ${submission.maxScore}` : ''}
              </span>
            </div>
            <div className={styles.overallFeedbackText}>
              {submission.feedback || 'Your instructor graded this worksheet without additional overall notes.'}
            </div>
          </div>
        ) : null}
        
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
              const whiteboardValue = field.type === 'whiteboard' ? normalizeWhiteboardAnswer(value) : null;
              const inputValue = getTextInputValue(value);
              const updateValue = (newVal: unknown) => handleInputChange(field.id, newVal, isShared);
              const onInputFocus = () => handleFocus(field.id, isShared);

              return (
                <div key={field.id} className={styles.fieldGroup}>
                  {field.type !== 'content' && <label className={styles.label}>{field.label}</label>}
                  
                  <div className={styles.inputWrapper}>
                    {/* Content Field (Static Instructions) - NO INPUT */}
                    {field.type === 'content' ? (
                      <div className={styles.instructionBox}>
                        {field.label}
                      </div>
                    ) : (
                      <>
                        {/* Interactive Fields */}
                        {field.type === 'textarea' ? (
                          <textarea 
                            className={`${styles.input} ${styles.textarea}`}
                            value={inputValue}
                            onChange={e => updateValue(e.target.value)}
                            onKeyDown={e => handleKeyDown(e, String(inputValue), updateValue)}
                            onFocus={onInputFocus}
                            disabled={isReadOnly}
                            placeholder={field.placeholder}
                          /> 
                        ) : field.type === 'whiteboard' ? (
                          <WhiteboardField
                            value={value}
                            onChange={updateValue}
                            readOnly={isReadOnly}
                            helperText={field.helperText}
                            explanationLabel={field.explanationLabel}
                            explanationPlaceholder={field.explanationPlaceholder}
                            height={field.whiteboardHeight}
                            onExplanationFocus={onInputFocus}
                            onExplanationKeyDown={(event) =>
                              handleKeyDown(
                                event,
                                whiteboardValue?.explanation || '',
                                (nextExplanation) => {
                                  updateValue({
                                    scene: whiteboardValue?.scene || null,
                                    explanation: nextExplanation,
                                  });
                                },
                              )
                            }
                          />
                        ) : field.type === 'table' && field.tableConfig ? (
                          <div className={styles.tableWrapper}>
                            <table className={styles.dataTable}>
                              <thead>
                                <tr>
                                  <th>{field.tableConfig.rowHeader || ''}</th>
                                  {field.tableConfig.columns.map((col, i) => (
                                    <th key={i}>{col}</th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {field.tableConfig.rows.map((rowLabel, rIndex) => (
                                  <tr key={rIndex}>
                                    <td className={styles.rowLabel}>{rowLabel}</td>
                                    {field.tableConfig?.columns.map((col, cIndex) => {
                                      const cellId = `${field.id}_${rIndex}_${cIndex}`;
                                      const cellValue = isShared ? (sharedData[cellId] || '') : (answers[cellId] || '');
                                      const cellInputValue = getTextInputValue(cellValue);
                                      const updateCell = (v: string) => handleInputChange(cellId, v, isShared);
                                      const onCellFocus = () => handleFocus(cellId, isShared);

                                      return (
                                        <td key={cIndex}>
                                          <input
                                            type="text"
                                            className={styles.tableInput}
                                            value={cellInputValue}
                                            onChange={e => updateCell(e.target.value)}
                                            onKeyDown={e => handleKeyDown(e, String(cellInputValue), updateCell)}
                                            onFocus={onCellFocus}
                                            disabled={isReadOnly}
                                          />
                                        </td>
                                      );
                                    })}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        ) : (
                          <div style={{width: '100%'}}> 
                              <input 
                              type={field.type === 'number' ? 'number' : 'text'}
                              className={styles.input}
                              value={inputValue}
                              onChange={e => updateValue(e.target.value)}
                              onKeyDown={e => field.type !== 'number' && handleKeyDown(e, String(inputValue), updateValue)}
                              onFocus={onInputFocus}
                              disabled={isReadOnly}
                              placeholder={field.placeholder}
                              />
                          </div>
                        )}
                        {field.suffix && <span className={styles.suffix}>{field.suffix}</span>}
                      </>
                    )}
                  </div>
                </div>
              );
            })}

            {submission?.status === 'graded' ? (() => {
              const sectionGrade = submission.sectionGrades?.find((grade) => grade.sectionId === section.id);
              if (!sectionGrade) {
                return null;
              }

              return (
                <div className={styles.sectionFeedbackCard}>
                  <div className={styles.sectionFeedbackHeader}>
                    <span className={styles.sectionFeedbackTitle}>Section feedback</span>
                    <span className={styles.sectionScorePill}>
                      {sectionGrade.score} / {sectionGrade.totalScore}
                    </span>
                  </div>
                  <div className={styles.sectionFeedbackText}>
                    {sectionGrade.comment || 'Full credit awarded for this section.'}
                  </div>
                </div>
              );
            })() : null}
          </div>
        ))}
      </div>

      <aside className={styles.sidebar}>
        <div className={styles.sidebarContent}>
          <div className={styles.sidebarTitle}>Math Tools</div>
          <p style={{fontSize: '0.8rem', color: '#64748b', marginBottom: '1rem'}}>
             Click a symbol to insert it into the active field.
          </p>
          <MathToolbar onInsert={handleGlobalInsertSymbol} />
        </div>
      </aside>

      <div className={styles.actionBar}>
        <div className={styles.actionContent}>
          <span className={styles.statusText}>
            Status: <strong>{submission?.status || 'New'}</strong> 
            {isSaving && ' (Saving...)'}
            {!isSaving && syncStatus && <span style={{marginLeft: '10px', fontSize: '0.9em', color: syncStatus.includes('Offline') ? 'orange' : '#10b981'}}>
              {syncStatus}
            </span>}
            {attemptCount > 0 && (
              <span className={styles.attemptInfo}>
                {' • '}
                <strong>
                  {maxAttempts === 0 ? `Attempt ${attemptCount} (unlimited)` : `Attempt ${attemptCount} of ${maxAttempts}`}
                </strong>
                {!canResubmit && <span style={{color: '#dc2626'}}> - Max attempts reached</span>}
              </span>
            )}
          </span>
          
          {!isReadOnly && (
            <div className={styles.buttons}>
              <button 
                className={styles.btnSave} 
                onClick={() => save('draft')} 
                disabled={!canResubmit}
              >
                Save Draft
              </button>
              
              <button 
                className={styles.btnSave} 
                style={{backgroundColor: '#0ea5e9'}}
                onClick={() => {
                   const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify({
                      student: { name: user.name, id: user.id },
                      labId: lab.id,
                      labTitle: lab.title,
                      timestamp: new Date().toISOString(),
                      answers: answers
                   }, null, 2));
                   const downloadAnchorNode = document.createElement('a');
                   downloadAnchorNode.setAttribute("href", dataStr);
                   downloadAnchorNode.setAttribute("download", `lab_${lab.id}_${user.id}_${new Date().toISOString().split('T')[0]}.json`);
                   document.body.appendChild(downloadAnchorNode); // required for firefox
                   downloadAnchorNode.click();
                   downloadAnchorNode.remove();
                }}
              >
                Download JSON
              </button>

              <button 
                className={styles.btnSave} 
                style={{backgroundColor: '#8b5cf6'}} // Violet
                onClick={handleDownloadPDF}
              >
                Download PDF
              </button>

              <button 
                className={styles.btnSubmit} 
                onClick={() => save('submitted')}
                disabled={!canResubmit || user.section === 'Guest'}
                title={
                  user.section === 'Guest' 
                    ? 'Guest users cannot submit to server. Use "Download JSON" to save your work.' 
                    : !canResubmit 
                      ? `Maximum attempts (${maxAttempts}) reached` 
                      : ''
                }
              >
                {attemptCount > 0 ? 'Resubmit' : 'Submit Final'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
