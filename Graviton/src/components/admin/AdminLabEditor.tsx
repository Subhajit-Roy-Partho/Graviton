'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import styles from '@/app/admin/admin.module.css';
import { Lab, LabField, LabSection } from '@/lib/types';
import {
  AdminAssetRecord,
  AdminLabBundle,
  ImageExpectation,
  RubricConditionType,
  RubricCriterion,
  RubricDefinition,
  RubricSectionDefinition,
  SaveDraftPayload,
  SyllabusDocumentVersion,
} from '@/lib/admin/types';

const FIELD_TYPES: LabField['type'][] = ['text', 'textarea', 'number', 'equation', 'table', 'content', 'whiteboard'];
const CONDITION_TYPES: RubricConditionType[] = [
  'all_parts_present',
  'n_of_m_parts_present',
  'keyword_or_concept_match',
  'numeric_range',
  'table_completion',
  'manual_override_guidance',
  'image_match',
  'text_explanation_match',
];

interface DeletedItem {
  id: string;
  label: string;
  kind: 'section' | 'field';
  sectionId?: string;
  data: LabSection | LabField;
  index: number;
}

function uid(prefix: string) {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function createCriterion(): RubricCriterion {
  return {
    id: uid('criterion'),
    label: 'Criterion label',
    conditionType: 'manual_override_guidance',
    points: 1,
    feedbackText: 'Describe how credit should be awarded or deducted.',
    keywords: [],
  };
}

function createImageExpectation(): ImageExpectation {
  return {
    id: uid('image_expectation'),
    label: 'Reference diagram',
    textDescription: 'Describe the expected visual answer.',
    referenceAssetIds: [],
    acceptableVariants: 'Equivalent diagrams should receive credit.',
    requiredElements: 'List the visual elements that must be present.',
    strictness: 'medium',
    toleranceNotes: 'Allow approximate layouts when the physics relationships are correct.',
  };
}

function sectionKeys(section: LabSection) {
  return section.fields.filter((field) => field.type !== 'content').map((field) => field.id);
}

function createRubricSection(section: LabSection): RubricSectionDefinition {
  return {
    id: section.id,
    title: section.title,
    pointsPossible: Math.max(1, sectionKeys(section).length),
    keys: sectionKeys(section),
    criteria: [createCriterion()],
    generatedDescription: '',
    imageExpectations: section.fields.some((field) => field.type === 'whiteboard') ? [createImageExpectation()] : [],
  };
}

function syncRubricWithWorksheet(worksheet: Lab, rubric: RubricDefinition): RubricDefinition {
  const syncedSections = worksheet.sections.map((section) => {
    const existing = rubric.sections.find((item) => item.id === section.id);
    if (!existing) {
      return createRubricSection(section);
    }

    return {
      ...existing,
      title: section.title,
      keys: sectionKeys(section),
      imageExpectations:
        section.fields.some((field) => field.type === 'whiteboard') || existing.imageExpectations.length > 0
          ? existing.imageExpectations.length > 0
            ? existing.imageExpectations
            : [createImageExpectation()]
          : [],
    };
  });

  return {
    ...rubric,
    courseTitle: worksheet.title,
    totalPoints: syncedSections.reduce((sum, section) => sum + section.pointsPossible, 0),
    sections: syncedSections,
  };
}

function diffCount(before: unknown, after: unknown): number {
  if (JSON.stringify(before) === JSON.stringify(after)) {
    return 0;
  }
  if (
    before &&
    after &&
    typeof before === 'object' &&
    typeof after === 'object' &&
    !Array.isArray(before) &&
    !Array.isArray(after)
  ) {
    const keys = new Set([...Object.keys(before as Record<string, unknown>), ...Object.keys(after as Record<string, unknown>)]);
    let count = 0;
    keys.forEach((key) => {
      count += diffCount((before as Record<string, unknown>)[key], (after as Record<string, unknown>)[key]);
    });
    return count || 1;
  }
  return 1;
}

export function AdminLabEditor({ labId }: { labId: string }) {
  const [bundle, setBundle] = useState<AdminLabBundle | null>(null);
  const [deletedItems, setDeletedItems] = useState<DeletedItem[]>([]);
  const [status, setStatus] = useState('');
  const [isWorking, setIsWorking] = useState(false);
  const [syllabusFile, setSyllabusFile] = useState<File | null>(null);
  const [openEditors, setOpenEditors] = useState<Record<string, boolean>>({});

  const loadBundle = async () => {
    const response = await fetch(`/api/admin/labs/${labId}/draft`);
    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || 'Unable to load the admin editor.');
    }
    setBundle(data);
  };

  useEffect(() => {
    loadBundle().catch((error) => {
      console.error(error);
      setStatus(error instanceof Error ? error.message : 'Unable to load the editor.');
    });
  }, [labId]);

  const worksheet = bundle?.draftWorksheet?.structure || null;
  const rubric = bundle?.draftRubric?.rubric || null;
  const publishedWorksheet = bundle?.publishedWorksheet?.structure || null;
  const publishedRubric = bundle?.publishedRubric?.rubric || null;
  const assets = bundle?.assets || [];

  const diffSummary = useMemo(() => {
    if (!worksheet || !publishedWorksheet || !rubric || !publishedRubric) {
      return 0;
    }
    return diffCount({ worksheet: publishedWorksheet, rubric: publishedRubric }, { worksheet, rubric });
  }, [worksheet, publishedWorksheet, rubric, publishedRubric]);

  const updateDraftState = (nextWorksheet: Lab, nextRubric: RubricDefinition) => {
    if (!bundle?.draftWorksheet || !bundle?.draftRubric) {
      return;
    }

    setBundle({
      ...bundle,
      draftWorksheet: {
        ...bundle.draftWorksheet,
        title: nextWorksheet.title,
        structure: nextWorksheet,
      },
      draftRubric: {
        ...bundle.draftRubric,
        rubric: syncRubricWithWorksheet(nextWorksheet, nextRubric),
      },
      summary: {
        ...bundle.summary,
        title: nextWorksheet.title,
      },
    });
  };

  const withDraft = (mutator: (worksheet: Lab, rubric: RubricDefinition) => void) => {
    if (!worksheet || !rubric) {
      return;
    }

    const nextWorksheet = deepClone(worksheet);
    const nextRubric = deepClone(rubric);
    mutator(nextWorksheet, nextRubric);
    updateDraftState(nextWorksheet, nextRubric);
  };

  const persistDraft = async () => {
    if (!worksheet || !rubric) {
      return;
    }
    setIsWorking(true);
    setStatus('');

    try {
      const payload: SaveDraftPayload = {
        worksheet,
        rubric,
      };
      const response = await fetch(`/api/admin/labs/${labId}/draft`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Unable to save the draft.');
      }
      setBundle(data);
      setDeletedItems([]);
      setStatus('Draft saved.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Unable to save the draft.');
    } finally {
      setIsWorking(false);
    }
  };

  const handlePublish = async () => {
    setIsWorking(true);
    setStatus('');
    try {
      const response = await fetch(`/api/admin/labs/${labId}/publish`, { method: 'POST' });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Unable to publish the draft.');
      }
      setBundle(data);
      setDeletedItems([]);
      setStatus('Draft published.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Unable to publish the draft.');
    } finally {
      setIsWorking(false);
    }
  };

  const handleRollback = async () => {
    setIsWorking(true);
    setStatus('');
    try {
      const response = await fetch(`/api/admin/labs/${labId}/rollback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Unable to rollback to a prior version.');
      }
      setBundle(data);
      setDeletedItems([]);
      setStatus('Rolled back to the previous published version.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Unable to rollback.');
    } finally {
      setIsWorking(false);
    }
  };

  const handleImportYaml = async () => {
    setIsWorking(true);
    setStatus('');
    try {
      const response = await fetch(`/api/admin/labs/${labId}/import-yaml`, { method: 'POST' });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Unable to import the YAML rubric.');
      }
      setBundle(data);
      setStatus('Imported the published YAML rubric into the draft.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Unable to import YAML.');
    } finally {
      setIsWorking(false);
    }
  };

  const handleExportYaml = async () => {
    setIsWorking(true);
    setStatus('');
    try {
      const response = await fetch(`/api/admin/labs/${labId}/export-yaml`, { method: 'POST' });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Unable to export the published rubric.');
      }
      setStatus(`Published rubric exported to ${data.filePath}.`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Unable to export YAML.');
    } finally {
      setIsWorking(false);
    }
  };

  const handleUploadSyllabus = async () => {
    if (!syllabusFile) {
      setStatus('Choose a syllabus file before uploading.');
      return;
    }

    setIsWorking(true);
    setStatus('');
    try {
      const formData = new FormData();
      formData.append('file', syllabusFile);
      const response = await fetch(`/api/admin/labs/${labId}/syllabus`, {
        method: 'POST',
        body: formData,
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Unable to upload the syllabus.');
      }
      setBundle((current) =>
        current
          ? {
              ...current,
              syllabusDocuments: [data.syllabus, ...current.syllabusDocuments.filter((item) => item.id !== data.syllabus.id)],
              summary: {
                ...current.summary,
                activeSyllabusVersionId: data.syllabus.id,
              },
            }
          : current,
      );
      setSyllabusFile(null);
      setStatus('Syllabus uploaded and activated.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Unable to upload the syllabus.');
    } finally {
      setIsWorking(false);
    }
  };

  const handleUploadAsset = async (file: File, sectionId: string, expectationId: string) => {
    setIsWorking(true);
    setStatus('');
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('entityType', 'rubric');
      formData.append('entityId', sectionId);
      formData.append('metadata', JSON.stringify({ expectationId }));

      const response = await fetch(`/api/admin/labs/${labId}/assets`, {
        method: 'POST',
        body: formData,
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Unable to upload the reference asset.');
      }

      const asset = data.asset as AdminAssetRecord;
      setBundle((current) => {
        if (!current?.draftRubric?.rubric) {
          return current;
        }

        const nextRubric = deepClone(current.draftRubric.rubric);
        const section = nextRubric.sections.find((item) => item.id === sectionId);
        const expectation = section?.imageExpectations.find((item) => item.id === expectationId);
        if (expectation) {
          expectation.referenceAssetIds = [...new Set([...expectation.referenceAssetIds, asset.id])];
        }

        return {
          ...current,
          draftRubric: {
            ...current.draftRubric,
            rubric: nextRubric,
          },
          assets: [asset, ...current.assets],
        };
      });
      setStatus(`Uploaded ${file.name}. Save the draft to preserve the new asset links.`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Unable to upload the asset.');
    } finally {
      setIsWorking(false);
    }
  };

  const restoreDeletedItem = (item: DeletedItem) => {
    if (!worksheet || !rubric) {
      return;
    }
    const nextWorksheet = deepClone(worksheet);
    if (item.kind === 'section') {
      nextWorksheet.sections.splice(item.index, 0, item.data as LabSection);
    } else {
      const section = nextWorksheet.sections.find((entry) => entry.id === item.sectionId);
      if (section) {
        section.fields.splice(item.index, 0, item.data as LabField);
      }
    }
    updateDraftState(nextWorksheet, syncRubricWithWorksheet(nextWorksheet, deepClone(rubric)));
    setDeletedItems((current) => current.filter((entry) => entry.id !== item.id));
  };

  const isEditorOpen = (key: string) => Boolean(openEditors[key]);
  const toggleEditor = (key: string) => {
    setOpenEditors((current) => ({
      ...current,
      [key]: !current[key],
    }));
  };

  const renderEditButton = (key: string, label: string) => (
    <button
      type="button"
      className={styles.editIconButton}
      onClick={() => toggleEditor(key)}
      aria-label={label}
      aria-expanded={isEditorOpen(key)}
      title={label}
    >
      <span aria-hidden="true">✎</span>
    </button>
  );

  const renderFieldPreview = (field: LabField) => {
    if (field.type === 'content') {
      return <div className={styles.instructionPreview}>{field.label}</div>;
    }

    if (field.type === 'textarea' || field.type === 'equation') {
      return (
        <div className={styles.previewInputWrap}>
          <textarea
            className={`${styles.previewInput} ${styles.previewTextarea}`}
            readOnly
            tabIndex={-1}
            value=""
            placeholder={field.placeholder || field.helperText || 'Response area'}
          />
          {field.suffix ? <span className={styles.previewSuffix}>{field.suffix}</span> : null}
        </div>
      );
    }

    if (field.type === 'whiteboard') {
      return (
        <div className={styles.previewWhiteboardBlock}>
          {field.helperText ? <p className={styles.previewHelperText}>{field.helperText}</p> : null}
          <div className={styles.previewWhiteboardCanvas}>Whiteboard / diagram area</div>
          <textarea
            className={`${styles.previewInput} ${styles.previewTextarea} ${styles.previewExplanation}`}
            readOnly
            tabIndex={-1}
            value=""
            placeholder={field.explanationPlaceholder || field.explanationLabel || 'Explanation area'}
          />
        </div>
      );
    }

    if (field.type === 'table' && field.tableConfig) {
      return (
        <div className={styles.previewTableWrapper}>
          <table className={styles.previewTable}>
            <thead>
              <tr>
                <th>{field.tableConfig.rowHeader || ''}</th>
                {field.tableConfig.columns.map((column, columnIndex) => (
                  <th key={`${field.id}-column-${columnIndex}`}>{column}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {field.tableConfig.rows.map((row, rowIndex) => (
                <tr key={`${field.id}-row-${rowIndex}`}>
                  <td className={styles.previewRowHeader}>{row}</td>
                  {field.tableConfig?.columns.map((_, columnIndex) => (
                    <td key={`${field.id}-cell-${rowIndex}-${columnIndex}`}>
                      <input className={styles.previewTableInput} readOnly tabIndex={-1} value="" />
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
      <div className={styles.previewInputWrap}>
        <input
          className={styles.previewInput}
          readOnly
          tabIndex={-1}
          value=""
          placeholder={field.placeholder || 'Response'}
          type={field.type === 'number' ? 'number' : 'text'}
        />
        {field.suffix ? <span className={styles.previewSuffix}>{field.suffix}</span> : null}
      </div>
    );
  };

  const renderFieldEditor = (section: LabSection, sectionIndex: number, field: LabField, fieldIndex: number) => (
    <div className={styles.inlineEditorPanel}>
      <div className={styles.triple}>
        <div>
          <label className={styles.label}>Field label</label>
          <input
            className={styles.input}
            value={field.label}
            onChange={(event) =>
              withDraft((nextWorksheet) => {
                nextWorksheet.sections[sectionIndex].fields[fieldIndex].label = event.target.value;
              })
            }
          />
        </div>
        <div>
          <label className={styles.label}>Field ID</label>
          <input
            className={styles.input}
            value={field.id}
            onChange={(event) =>
              withDraft((nextWorksheet) => {
                nextWorksheet.sections[sectionIndex].fields[fieldIndex].id = event.target.value;
              })
            }
          />
        </div>
        <div>
          <label className={styles.label}>Field type</label>
          <select
            className={styles.select}
            value={field.type}
            onChange={(event) =>
              withDraft((nextWorksheet) => {
                nextWorksheet.sections[sectionIndex].fields[fieldIndex].type = event.target.value as LabField['type'];
              })
            }
          >
            {FIELD_TYPES.map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className={styles.split} style={{ marginTop: '0.85rem' }}>
        <div>
          <label className={styles.label}>Placeholder / helper prompt</label>
          <textarea
            className={`${styles.textarea} ${styles.compactTextarea}`}
            value={field.placeholder || field.helperText || ''}
            onChange={(event) =>
              withDraft((nextWorksheet) => {
                nextWorksheet.sections[sectionIndex].fields[fieldIndex].placeholder = event.target.value;
                nextWorksheet.sections[sectionIndex].fields[fieldIndex].helperText = event.target.value;
              })
            }
          />
        </div>
        <div>
          <label className={styles.label}>Suffix / units</label>
          <input
            className={styles.input}
            value={field.suffix || ''}
            onChange={(event) =>
              withDraft((nextWorksheet) => {
                nextWorksheet.sections[sectionIndex].fields[fieldIndex].suffix = event.target.value;
              })
            }
          />
        </div>
      </div>

      {field.type === 'table' ? (
        <div className={styles.triple} style={{ marginTop: '0.85rem' }}>
          <div>
            <label className={styles.label}>Columns (comma-separated)</label>
            <textarea
              className={`${styles.textarea} ${styles.compactTextarea}`}
              value={field.tableConfig?.columns.join(', ') || ''}
              onChange={(event) =>
                withDraft((nextWorksheet) => {
                  nextWorksheet.sections[sectionIndex].fields[fieldIndex].tableConfig = {
                    columns: event.target.value.split(',').map((value) => value.trim()).filter(Boolean),
                    rows: field.tableConfig?.rows || [],
                    rowHeader: field.tableConfig?.rowHeader,
                  };
                })
              }
            />
          </div>
          <div>
            <label className={styles.label}>Rows (comma-separated)</label>
            <textarea
              className={`${styles.textarea} ${styles.compactTextarea}`}
              value={field.tableConfig?.rows.join(', ') || ''}
              onChange={(event) =>
                withDraft((nextWorksheet) => {
                  nextWorksheet.sections[sectionIndex].fields[fieldIndex].tableConfig = {
                    columns: field.tableConfig?.columns || [],
                    rows: event.target.value.split(',').map((value) => value.trim()).filter(Boolean),
                    rowHeader: field.tableConfig?.rowHeader,
                  };
                })
              }
            />
          </div>
          <div>
            <label className={styles.label}>Row header</label>
            <input
              className={styles.input}
              value={field.tableConfig?.rowHeader || ''}
              onChange={(event) =>
                withDraft((nextWorksheet) => {
                  nextWorksheet.sections[sectionIndex].fields[fieldIndex].tableConfig = {
                    columns: field.tableConfig?.columns || [],
                    rows: field.tableConfig?.rows || [],
                    rowHeader: event.target.value,
                  };
                })
              }
            />
          </div>
        </div>
      ) : null}

      <div className={styles.linkRow} style={{ marginTop: '0.85rem' }}>
        <button
          className={styles.smallButton}
          onClick={() =>
            withDraft((nextWorksheet) => {
              const copy = deepClone(nextWorksheet.sections[sectionIndex].fields[fieldIndex]);
              copy.id = uid(copy.id);
              copy.label = `${copy.label} copy`;
              nextWorksheet.sections[sectionIndex].fields.splice(fieldIndex + 1, 0, copy);
            })
          }
        >
          Duplicate
        </button>
        <button
          className={styles.dangerButton}
          onClick={() =>
            withDraft((nextWorksheet) => {
              const [removed] = nextWorksheet.sections[sectionIndex].fields.splice(fieldIndex, 1);
              if (removed) {
                setDeletedItems((current) => [
                  ...current,
                  {
                    id: uid('deleted_field'),
                    label: removed.label,
                    kind: 'field',
                    sectionId: section.id,
                    data: removed,
                    index: fieldIndex,
                  },
                ]);
              }
            })
          }
        >
          Delete field
        </button>
      </div>
    </div>
  );

  const renderRubricEditor = (section: LabSection, rubricSection: RubricSectionDefinition) => (
    <div className={styles.inlineEditorPanel}>
      <div className={styles.fieldCard}>
        <h3 className={styles.sectionTitle}>Rubric section</h3>
        <div className={styles.triple}>
          <div>
            <label className={styles.label}>Title</label>
            <input
              className={styles.input}
              value={rubricSection.title}
              onChange={(event) =>
                withDraft((_nextWorksheet, nextRubric) => {
                  const target = nextRubric.sections.find((item) => item.id === section.id);
                  if (target) {
                    target.title = event.target.value;
                  }
                })
              }
            />
          </div>
          <div>
            <label className={styles.label}>Points possible</label>
            <input
              className={styles.input}
              type="number"
              min="0"
              step="0.5"
              value={rubricSection.pointsPossible}
              onChange={(event) =>
                withDraft((_nextWorksheet, nextRubric) => {
                  const target = nextRubric.sections.find((item) => item.id === section.id);
                  if (target) {
                    target.pointsPossible = Number(event.target.value) || 0;
                  }
                })
              }
            />
          </div>
          <div>
            <label className={styles.label}>Bound keys</label>
            <textarea
              className={`${styles.textarea} ${styles.compactTextarea}`}
              value={rubricSection.keys.join(', ')}
              onChange={(event) =>
                withDraft((_nextWorksheet, nextRubric) => {
                  const target = nextRubric.sections.find((item) => item.id === section.id);
                  if (target) {
                    target.keys = event.target.value.split(',').map((value) => value.trim()).filter(Boolean);
                  }
                })
              }
            />
          </div>
        </div>
      </div>

      <div className={styles.fieldCard}>
        <div className={styles.row} style={{ marginBottom: '0.75rem' }}>
          <h3 className={styles.sectionTitle}>Rubric criteria</h3>
          <button
            className={styles.smallButton}
            onClick={() =>
              withDraft((_nextWorksheet, nextRubric) => {
                const target = nextRubric.sections.find((item) => item.id === section.id);
                target?.criteria.push(createCriterion());
              })
            }
          >
            Add criterion
          </button>
        </div>
        <div className={styles.criterionList}>
          {rubricSection.criteria.map((criterion, criterionIndex) => (
            <div key={criterion.id} className={styles.criterionCard}>
              <div className={styles.triple}>
                <div>
                  <label className={styles.label}>Label</label>
                  <input
                    className={styles.input}
                    value={criterion.label}
                    onChange={(event) =>
                      withDraft((_nextWorksheet, nextRubric) => {
                        const target = nextRubric.sections.find((item) => item.id === section.id)?.criteria[criterionIndex];
                        if (target) {
                          target.label = event.target.value;
                        }
                      })
                    }
                  />
                </div>
                <div>
                  <label className={styles.label}>Condition</label>
                  <select
                    className={styles.select}
                    value={criterion.conditionType}
                    onChange={(event) =>
                      withDraft((_nextWorksheet, nextRubric) => {
                        const target = nextRubric.sections.find((item) => item.id === section.id)?.criteria[criterionIndex];
                        if (target) {
                          target.conditionType = event.target.value as RubricConditionType;
                        }
                      })
                    }
                  >
                    {CONDITION_TYPES.map((type) => (
                      <option key={type} value={type}>
                        {type}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={styles.label}>Points</label>
                  <input
                    className={styles.input}
                    type="number"
                    min="0"
                    step="0.5"
                    value={criterion.points}
                    onChange={(event) =>
                      withDraft((_nextWorksheet, nextRubric) => {
                        const target = nextRubric.sections.find((item) => item.id === section.id)?.criteria[criterionIndex];
                        if (target) {
                          target.points = Number(event.target.value) || 0;
                        }
                      })
                    }
                  />
                </div>
              </div>

              <div className={styles.split} style={{ marginTop: '0.85rem' }}>
                <div>
                  <label className={styles.label}>Feedback text</label>
                  <textarea
                    className={`${styles.textarea} ${styles.compactTextarea}`}
                    value={criterion.feedbackText}
                    onChange={(event) =>
                      withDraft((_nextWorksheet, nextRubric) => {
                        const target = nextRubric.sections.find((item) => item.id === section.id)?.criteria[criterionIndex];
                        if (target) {
                          target.feedbackText = event.target.value;
                        }
                      })
                    }
                  />
                </div>
                <div>
                  <label className={styles.label}>Keywords / values</label>
                  <textarea
                    className={`${styles.textarea} ${styles.compactTextarea}`}
                    value={criterion.keywords?.join(', ') || ''}
                    onChange={(event) =>
                      withDraft((_nextWorksheet, nextRubric) => {
                        const target = nextRubric.sections.find((item) => item.id === section.id)?.criteria[criterionIndex];
                        if (target) {
                          target.keywords = event.target.value.split(',').map((value) => value.trim()).filter(Boolean);
                        }
                      })
                    }
                  />
                </div>
              </div>

              <div className={styles.triple} style={{ marginTop: '0.85rem' }}>
                <div>
                  <label className={styles.label}>Required count</label>
                  <input
                    className={styles.input}
                    type="number"
                    value={criterion.requiredCount ?? ''}
                    onChange={(event) =>
                      withDraft((_nextWorksheet, nextRubric) => {
                        const target = nextRubric.sections.find((item) => item.id === section.id)?.criteria[criterionIndex];
                        if (target) {
                          target.requiredCount = event.target.value ? Number(event.target.value) : null;
                        }
                      })
                    }
                  />
                </div>
                <div>
                  <label className={styles.label}>Total count</label>
                  <input
                    className={styles.input}
                    type="number"
                    value={criterion.totalCount ?? ''}
                    onChange={(event) =>
                      withDraft((_nextWorksheet, nextRubric) => {
                        const target = nextRubric.sections.find((item) => item.id === section.id)?.criteria[criterionIndex];
                        if (target) {
                          target.totalCount = event.target.value ? Number(event.target.value) : null;
                        }
                      })
                    }
                  />
                </div>
                <div>
                  <label className={styles.label}>Tolerance notes</label>
                  <input
                    className={styles.input}
                    value={criterion.toleranceNotes || ''}
                    onChange={(event) =>
                      withDraft((_nextWorksheet, nextRubric) => {
                        const target = nextRubric.sections.find((item) => item.id === section.id)?.criteria[criterionIndex];
                        if (target) {
                          target.toleranceNotes = event.target.value;
                        }
                      })
                    }
                  />
                </div>
              </div>

              <div className={styles.linkRow} style={{ marginTop: '0.85rem' }}>
                <button
                  className={styles.dangerButton}
                  onClick={() =>
                    withDraft((_nextWorksheet, nextRubric) => {
                      const target = nextRubric.sections.find((item) => item.id === section.id);
                      if (target) {
                        target.criteria.splice(criterionIndex, 1);
                      }
                    })
                  }
                >
                  Delete criterion
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className={styles.fieldCard}>
        <div className={styles.row} style={{ marginBottom: '0.75rem' }}>
          <h3 className={styles.sectionTitle}>Image evaluation</h3>
          <button
            className={styles.smallButton}
            onClick={() =>
              withDraft((_nextWorksheet, nextRubric) => {
                const target = nextRubric.sections.find((item) => item.id === section.id);
                target?.imageExpectations.push(createImageExpectation());
              })
            }
          >
            Add image expectation
          </button>
        </div>

        <div className={styles.expectationList}>
          {rubricSection.imageExpectations.map((expectation, expectationIndex) => {
            const relatedAssets = assets.filter((asset) => expectation.referenceAssetIds.includes(asset.id));
            return (
              <div key={expectation.id} className={styles.imageExpectationCard}>
                <div className={styles.triple}>
                  <div>
                    <label className={styles.label}>Label</label>
                    <input
                      className={styles.input}
                      value={expectation.label}
                      onChange={(event) =>
                        withDraft((_nextWorksheet, nextRubric) => {
                          const target = nextRubric.sections.find((item) => item.id === section.id)?.imageExpectations[expectationIndex];
                          if (target) {
                            target.label = event.target.value;
                          }
                        })
                      }
                    />
                  </div>
                  <div>
                    <label className={styles.label}>Strictness</label>
                    <select
                      className={styles.select}
                      value={expectation.strictness}
                      onChange={(event) =>
                        withDraft((_nextWorksheet, nextRubric) => {
                          const target = nextRubric.sections.find((item) => item.id === section.id)?.imageExpectations[expectationIndex];
                          if (target) {
                            target.strictness = event.target.value as ImageExpectation['strictness'];
                          }
                        })
                      }
                    >
                      <option value="low">low</option>
                      <option value="medium">medium</option>
                      <option value="high">high</option>
                    </select>
                  </div>
                  <div>
                    <label className={styles.label}>Reference assets</label>
                    <div className={styles.input}>{expectation.referenceAssetIds.length}</div>
                  </div>
                </div>

                <div className={styles.split} style={{ marginTop: '0.85rem' }}>
                  <div>
                    <label className={styles.label}>Expected diagram description</label>
                    <textarea
                      className={styles.textarea}
                      value={expectation.textDescription}
                      onChange={(event) =>
                        withDraft((_nextWorksheet, nextRubric) => {
                          const target = nextRubric.sections.find((item) => item.id === section.id)?.imageExpectations[expectationIndex];
                          if (target) {
                            target.textDescription = event.target.value;
                          }
                        })
                      }
                    />
                  </div>
                  <div>
                    <label className={styles.label}>Required elements</label>
                    <textarea
                      className={`${styles.textarea} ${styles.compactTextarea}`}
                      value={expectation.requiredElements || ''}
                      onChange={(event) =>
                        withDraft((_nextWorksheet, nextRubric) => {
                          const target = nextRubric.sections.find((item) => item.id === section.id)?.imageExpectations[expectationIndex];
                          if (target) {
                            target.requiredElements = event.target.value;
                          }
                        })
                      }
                    />
                    <label className={styles.label} style={{ marginTop: '0.85rem' }}>
                      Tolerance notes
                    </label>
                    <textarea
                      className={`${styles.textarea} ${styles.compactTextarea}`}
                      value={expectation.toleranceNotes || ''}
                      onChange={(event) =>
                        withDraft((_nextWorksheet, nextRubric) => {
                          const target = nextRubric.sections.find((item) => item.id === section.id)?.imageExpectations[expectationIndex];
                          if (target) {
                            target.toleranceNotes = event.target.value;
                          }
                        })
                      }
                    />
                  </div>
                </div>

                <div className={styles.uploadRow} style={{ marginTop: '0.85rem' }}>
                  <input
                    className={styles.input}
                    type="file"
                    accept="image/*"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file) {
                        handleUploadAsset(file, section.id, expectation.id);
                        event.target.value = '';
                      }
                    }}
                  />
                </div>

                <div className={styles.linkRow} style={{ marginTop: '0.85rem' }}>
                  {relatedAssets.map((asset) => (
                    <a key={asset.id} className={styles.link} href={asset.storageUrl || '#'} target="_blank" rel="noreferrer">
                      {asset.fileName}
                    </a>
                  ))}
                  {relatedAssets.length === 0 ? <span className={styles.statusNote}>No reference images linked yet.</span> : null}
                </div>

                <div className={styles.linkRow} style={{ marginTop: '0.85rem' }}>
                  <button
                    className={styles.dangerButton}
                    onClick={() =>
                      withDraft((_nextWorksheet, nextRubric) => {
                        const target = nextRubric.sections.find((item) => item.id === section.id);
                        if (target) {
                          target.imageExpectations.splice(expectationIndex, 1);
                        }
                      })
                    }
                  >
                    Delete image expectation
                  </button>
                </div>
              </div>
            );
          })}
          {rubricSection.imageExpectations.length === 0 ? <div className={styles.emptyState}>Add image expectations when a whiteboard or drawing answer needs guided visual evaluation.</div> : null}
        </div>
      </div>
    </div>
  );

  if (!bundle || !worksheet || !rubric) {
    return (
      <div className={styles.shell}>
        <div className={styles.emptyState}>Loading authoring workspace...</div>
      </div>
    );
  }

  return (
    <div className={styles.shell}>
      <Link className={styles.backLink} href="/admin">
        Back to admin dashboard
      </Link>

      <section className={styles.hero}>
        <div>
          <span className={styles.eyebrow}>Worksheet Authoring</span>
          <h1 className={styles.title}>{bundle.summary.title}</h1>
          <p className={styles.subtitle}>
            Edit worksheet structure, refine rubric logic, attach syllabus documents, and keep the attribution
            trail visible before anything goes live to students.
          </p>
        </div>
        <div className={styles.actions}>
          <button className={styles.secondaryButton} disabled={isWorking} onClick={persistDraft}>
            Save draft
          </button>
          <button className={styles.primaryButton} disabled={isWorking} onClick={handlePublish}>
            Publish changes
          </button>
          <button className={styles.dangerButton} disabled={isWorking} onClick={handleRollback}>
            Roll back
          </button>
        </div>
      </section>

      <div className={styles.metrics}>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Last edited by</span>
          <span className={styles.metricValue}>{bundle.summary.lastEditedBy || 'Unknown'}</span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Published by</span>
          <span className={styles.metricValue}>{bundle.summary.publishedBy || 'Not yet published'}</span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Draft differences</span>
          <span className={styles.metricValue}>{diffSummary}</span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Syllabus versions</span>
          <span className={styles.metricValue}>{bundle.syllabusDocuments.length}</span>
        </div>
      </div>

      <div className={styles.toolbar}>
        <button className={styles.ghostButton} disabled={isWorking} onClick={handleImportYaml}>
          Import YAML
        </button>
        <button className={styles.ghostButton} disabled={isWorking} onClick={handleExportYaml}>
          Export published YAML
        </button>
        <Link className={styles.ghostButton} href={`/admin/labs/${labId}/preview`}>
          Preview draft
        </Link>
        <Link className={styles.ghostButton} href={`/admin/labs/${labId}/history`}>
          Activity history
        </Link>
      </div>

      {status ? <p className={styles.statusNote}>{status}</p> : null}

      <div className={styles.grid}>
        <aside className={styles.sidebar}>
          <h2 className={styles.sidebarTitle}>Section outline</h2>
          <div className={styles.sectionList}>
            {worksheet.sections.map((section, sectionIndex) => (
              <div key={section.id} className={styles.sectionItem}>
                <div className={styles.sectionItemHeader}>
                  <div>
                    <strong>{section.title}</strong>
                    <div className={styles.statusNote}>{section.fields.length} fields</div>
                  </div>
                  <span className={styles.pill}>{rubric.sections.find((item) => item.id === section.id)?.pointsPossible || 0} pts</span>
                </div>
                <div className={styles.linkRow} style={{ marginTop: '0.8rem' }}>
                  <button
                    className={styles.smallButton}
                    onClick={() =>
                      withDraft((nextWorksheet) => {
                        if (sectionIndex > 0) {
                          [nextWorksheet.sections[sectionIndex - 1], nextWorksheet.sections[sectionIndex]] = [
                            nextWorksheet.sections[sectionIndex],
                            nextWorksheet.sections[sectionIndex - 1],
                          ];
                        }
                      })
                    }
                  >
                    Move up
                  </button>
                  <button
                    className={styles.smallButton}
                    onClick={() =>
                      withDraft((nextWorksheet) => {
                        if (sectionIndex < nextWorksheet.sections.length - 1) {
                          [nextWorksheet.sections[sectionIndex + 1], nextWorksheet.sections[sectionIndex]] = [
                            nextWorksheet.sections[sectionIndex],
                            nextWorksheet.sections[sectionIndex + 1],
                          ];
                        }
                      })
                    }
                  >
                    Move down
                  </button>
                  <button
                    className={styles.dangerButton}
                    onClick={() =>
                      withDraft((nextWorksheet) => {
                        const [removed] = nextWorksheet.sections.splice(sectionIndex, 1);
                        if (removed) {
                          setDeletedItems((current) => [
                            ...current,
                            {
                              id: uid('deleted_section'),
                              label: removed.title,
                              kind: 'section',
                              data: removed,
                              index: sectionIndex,
                            },
                          ]);
                        }
                      })
                    }
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>

          <button
            className={styles.primaryButton}
            style={{ marginTop: '1rem' }}
            onClick={() =>
              withDraft((nextWorksheet, nextRubric) => {
                const newSection: LabSection = {
                  id: uid('sec'),
                  title: `New Section ${nextWorksheet.sections.length + 1}`,
                  description: 'Describe the purpose of this section.',
                  fields: [
                    {
                      id: uid('field'),
                      label: 'New question',
                      type: 'textarea',
                      required: true,
                    },
                  ],
                };
                nextWorksheet.sections.push(newSection);
                nextRubric.sections.push(createRubricSection(newSection));
              })
            }
          >
            Add section
          </button>

          <div style={{ marginTop: '1.35rem' }}>
            <h3 className={styles.sectionTitle}>Recently removed</h3>
            <div className={styles.deletedList}>
              {deletedItems.map((item) => (
                <div key={item.id} className={styles.sectionItem}>
                  <div className={styles.sectionItemHeader}>
                    <div>
                      <strong>{item.label}</strong>
                      <div className={styles.statusNote}>{item.kind}</div>
                    </div>
                    <button className={styles.smallButton} onClick={() => restoreDeletedItem(item)}>
                      Restore
                    </button>
                  </div>
                </div>
              ))}
              {deletedItems.length === 0 ? <div className={styles.emptyState}>Deleted draft items can be restored here before you publish.</div> : null}
            </div>
          </div>

          <div style={{ marginTop: '1.35rem' }}>
            <h3 className={styles.sectionTitle}>Syllabus manager</h3>
            <div className={styles.stack}>
              <input
                className={styles.input}
                type="file"
                accept=".pdf,.doc,.docx"
                onChange={(event) => setSyllabusFile(event.target.files?.[0] || null)}
              />
              <button className={styles.secondaryButton} disabled={isWorking} onClick={handleUploadSyllabus}>
                Upload and activate syllabus
              </button>
              <div className={styles.stack}>
                {bundle.syllabusDocuments.map((document: SyllabusDocumentVersion) => (
                  <div key={document.id} className={styles.syllabusCard}>
                    <strong>{document.fileName}</strong>
                    <div className={styles.historyMeta}>
                      <span>Version {document.versionNumber}</span>
                      <span>Status: {document.status}</span>
                      <span>By: {document.createdBy || 'Unknown'}</span>
                    </div>
                    {document.storageUrl ? (
                      <a className={styles.link} href={document.storageUrl} target="_blank" rel="noreferrer">
                        Open document
                      </a>
                    ) : null}
                  </div>
                ))}
                {bundle.syllabusDocuments.length === 0 ? <div className={styles.emptyState}>No syllabus versions uploaded yet.</div> : null}
              </div>
            </div>
          </div>
        </aside>

        <section className={styles.stack}>
          <div className={styles.documentCanvas}>
            <div className={styles.documentHeader}>
              <div className={styles.documentHeadingRow}>
                <div>
                  <div className={styles.documentEyebrow}>Draft worksheet</div>
                  <h2 className={styles.documentTitle}>{worksheet.title}</h2>
                </div>
                {renderEditButton('worksheet:title', 'Edit worksheet title')}
              </div>
              <p className={styles.documentIntro}>
                This editor mirrors the worksheet/PDF layout. Use the pencil icons beside titles and fields to open
                the detailed controls only where you need them.
              </p>
              {isEditorOpen('worksheet:title') ? (
                <div className={styles.inlineEditorPanel}>
                  <label className={styles.label}>Worksheet title</label>
                  <input
                    className={styles.input}
                    value={worksheet.title}
                    onChange={(event) =>
                      withDraft((nextWorksheet, nextRubric) => {
                        nextWorksheet.title = event.target.value;
                        nextRubric.courseTitle = event.target.value;
                      })
                    }
                  />
                </div>
              ) : null}
            </div>

            {worksheet.sections.map((section, sectionIndex) => {
              const rubricSection = rubric.sections.find((item) => item.id === section.id) || createRubricSection(section);
              return (
                <article key={section.id} className={styles.documentSection}>
                  <div className={styles.documentSectionHeader}>
                    <div className={styles.documentSectionHeading}>
                      <div className={styles.documentTitleAction}>
                        <h3 className={styles.documentSectionTitle}>{section.title}</h3>
                        {renderEditButton(`section:${section.id}`, `Edit ${section.title}`)}
                      </div>
                      {section.description ? <p className={styles.documentSectionDescription}>{section.description}</p> : null}
                    </div>

                    <div className={styles.documentSectionMeta}>
                      <span className={styles.pill}>{rubricSection.pointsPossible} pts</span>
                      <button
                        className={styles.smallButton}
                        onClick={() =>
                          withDraft((nextWorksheet) => {
                            if (sectionIndex > 0) {
                              [nextWorksheet.sections[sectionIndex - 1], nextWorksheet.sections[sectionIndex]] = [
                                nextWorksheet.sections[sectionIndex],
                                nextWorksheet.sections[sectionIndex - 1],
                              ];
                            }
                          })
                        }
                      >
                        Move up
                      </button>
                      <button
                        className={styles.smallButton}
                        onClick={() =>
                          withDraft((nextWorksheet) => {
                            if (sectionIndex < nextWorksheet.sections.length - 1) {
                              [nextWorksheet.sections[sectionIndex + 1], nextWorksheet.sections[sectionIndex]] = [
                                nextWorksheet.sections[sectionIndex],
                                nextWorksheet.sections[sectionIndex + 1],
                              ];
                            }
                          })
                        }
                      >
                        Move down
                      </button>
                      <button
                        className={styles.secondaryButton}
                        onClick={() => toggleEditor(`rubric:${section.id}`)}
                      >
                        {isEditorOpen(`rubric:${section.id}`) ? 'Hide rubric' : 'Edit rubric'}
                      </button>
                      <button
                        className={styles.dangerButton}
                        onClick={() =>
                          withDraft((nextWorksheet) => {
                            const [removed] = nextWorksheet.sections.splice(sectionIndex, 1);
                            if (removed) {
                              setDeletedItems((current) => [
                                ...current,
                                {
                                  id: uid('deleted_section'),
                                  label: removed.title,
                                  kind: 'section',
                                  data: removed,
                                  index: sectionIndex,
                                },
                              ]);
                            }
                          })
                        }
                      >
                        Delete
                      </button>
                    </div>
                  </div>

                  {isEditorOpen(`section:${section.id}`) ? (
                    <div className={styles.inlineEditorPanel}>
                      <div className={styles.split}>
                        <div>
                          <label className={styles.label}>Section title</label>
                          <input
                            className={styles.input}
                            value={section.title}
                            onChange={(event) =>
                              withDraft((nextWorksheet) => {
                                nextWorksheet.sections[sectionIndex].title = event.target.value;
                              })
                            }
                          />
                        </div>
                        <div>
                          <label className={styles.label}>Section ID</label>
                          <input
                            className={styles.input}
                            value={section.id}
                            onChange={(event) =>
                              withDraft((nextWorksheet, nextRubric) => {
                                const nextValue = event.target.value;
                                nextWorksheet.sections[sectionIndex].id = nextValue;
                                const targetSection = nextRubric.sections.find((item) => item.id === section.id);
                                if (targetSection) {
                                  targetSection.id = nextValue;
                                }
                              })
                            }
                          />
                        </div>
                      </div>
                      <div style={{ marginTop: '0.85rem' }}>
                        <label className={styles.label}>Section description</label>
                        <textarea
                          className={styles.textarea}
                          value={section.description || ''}
                          onChange={(event) =>
                            withDraft((nextWorksheet) => {
                              nextWorksheet.sections[sectionIndex].description = event.target.value;
                            })
                          }
                        />
                      </div>
                    </div>
                  ) : null}

                  {isEditorOpen(`rubric:${section.id}`) ? renderRubricEditor(section, rubricSection) : null}

                  <div className={styles.documentFieldsHeader}>
                    <h4 className={styles.sectionTitle}>Fields</h4>
                    <button
                      className={styles.smallButton}
                      onClick={() =>
                        withDraft((nextWorksheet) => {
                          nextWorksheet.sections[sectionIndex].fields.push({
                            id: uid('field'),
                            label: `Question ${nextWorksheet.sections[sectionIndex].fields.length + 1}`,
                            type: 'textarea',
                            required: false,
                          });
                        })
                      }
                    >
                      Add field
                    </button>
                  </div>

                  <div className={styles.documentFieldList}>
                    {section.fields.map((field, fieldIndex) => {
                      const editorKey = `field:${section.id}:${field.id}`;
                      return (
                        <div key={field.id} className={styles.documentFieldCard}>
                          {field.type === 'content' ? (
                            <>
                              <div className={styles.documentFieldToolbar}>
                                <div className={styles.documentFieldMeta}>
                                  <span className={styles.code}>{field.id}</span>
                                  <span className={styles.pill}>instruction</span>
                                </div>
                                {renderEditButton(editorKey, `Edit instruction ${field.id}`)}
                              </div>
                              {renderFieldPreview(field)}
                            </>
                          ) : (
                            <>
                              <div className={styles.documentFieldHeader}>
                                <div className={styles.documentFieldLabelRow}>
                                  <label className={styles.documentFieldLabel}>{field.label}</label>
                                  {field.required ? <span className={styles.requiredTag}>required</span> : null}
                                </div>
                                <div className={styles.documentFieldControls}>
                                  <span className={styles.documentFieldMetaText}>
                                    {field.type} · {field.id}
                                  </span>
                                  {renderEditButton(editorKey, `Edit ${field.label}`)}
                                </div>
                              </div>
                              {renderFieldPreview(field)}
                            </>
                          )}

                          {isEditorOpen(editorKey) ? renderFieldEditor(section, sectionIndex, field, fieldIndex) : null}
                        </div>
                      );
                    })}
                  </div>
                </article>
              );
            })}
          </div>

          <div className={styles.panel}>
            <h2 className={styles.panelTitle}>Publish review</h2>
            <div className={styles.historyMeta}>
              <span>Draft worksheet version: {bundle.draftWorksheet?.versionNumber}</span>
              <span>Published worksheet version: {bundle.publishedWorksheet?.versionNumber}</span>
              <span>Draft rubric version: {bundle.draftRubric?.versionNumber}</span>
              <span>Published rubric version: {bundle.publishedRubric?.versionNumber}</span>
            </div>
            <div className={styles.emptyState}>
              {diffSummary > 0
                ? `${diffSummary} differences are currently queued between the draft and the student-visible published version.`
                : 'The draft currently matches the published version.'}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
