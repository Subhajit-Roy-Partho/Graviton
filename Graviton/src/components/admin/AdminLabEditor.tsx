'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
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
const CONDITION_LABELS: Record<RubricConditionType, string> = {
  all_parts_present: 'All parts',
  n_of_m_parts_present: 'N of M',
  keyword_or_concept_match: 'Keywords',
  numeric_range: 'Numeric range',
  table_completion: 'Table',
  manual_override_guidance: 'Manual',
  image_match: 'Image match',
  text_explanation_match: 'Text match',
};

interface DeletedItem {
  id: string;
  label: string;
  kind: 'section' | 'field';
  sectionId?: string;
  data: LabSection | LabField;
  index: number;
}

type InspectorTarget =
  | { type: 'worksheet' }
  | { type: 'section'; sectionId: string }
  | { type: 'field'; sectionId: string; fieldId: string }
  | { type: 'rubric'; sectionId: string }
  | null;

type StatusTone = 'info' | 'success' | 'error';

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

function createTableConfig(existing?: LabField['tableConfig']) {
  return {
    columns: existing?.columns?.length ? existing.columns : ['Trial 1', 'Trial 2'],
    rows: existing?.rows?.length ? existing.rows : ['Measurement 1', 'Measurement 2'],
    rowHeader: existing?.rowHeader || 'Measurement',
  };
}

function applyFieldTypeDefaults(field: LabField, nextType: LabField['type']) {
  field.type = nextType;

  if (nextType === 'table') {
    field.tableConfig = createTableConfig(field.tableConfig);
  } else if (field.tableConfig) {
    delete field.tableConfig;
  }

  if (nextType === 'whiteboard') {
    field.helperText = field.helperText || 'Sketch the setup or relationship that supports your answer.';
    field.explanationLabel = field.explanationLabel || 'Explanation';
    field.explanationPlaceholder = field.explanationPlaceholder || 'Explain the physics shown in your sketch.';
  }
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

function syncBundleForEditor(bundle: AdminLabBundle): AdminLabBundle {
  const nextBundle: AdminLabBundle = { ...bundle };

  if (bundle.draftWorksheet && bundle.draftRubric) {
    nextBundle.draftRubric = {
      ...bundle.draftRubric,
      rubric: syncRubricWithWorksheet(bundle.draftWorksheet.structure, bundle.draftRubric.rubric),
    };
  }

  if (bundle.publishedWorksheet && bundle.publishedRubric) {
    nextBundle.publishedRubric = {
      ...bundle.publishedRubric,
      rubric: syncRubricWithWorksheet(bundle.publishedWorksheet.structure, bundle.publishedRubric.rubric),
    };
  }

  return nextBundle;
}

export function AdminLabEditor({ labId }: { labId: string }) {
  const [bundle, setBundle] = useState<AdminLabBundle | null>(null);
  const [deletedItems, setDeletedItems] = useState<DeletedItem[]>([]);
  const [status, setStatus] = useState<{ message: string; tone: StatusTone } | null>(null);
  const [isWorking, setIsWorking] = useState(false);
  const [syllabusFile, setSyllabusFile] = useState<File | null>(null);
  const [inspectorTarget, setInspectorTarget] = useState<InspectorTarget>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  const updateStatus = useCallback((message: string, tone: StatusTone = 'info') => {
    setStatus({ message, tone });
  }, []);

  const loadBundle = useCallback(async () => {
    const response = await fetch(`/api/admin/labs/${labId}/draft`);
    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || 'Unable to load the admin editor.');
    }
    setBundle(syncBundleForEditor(data));
  }, [labId]);

  useEffect(() => {
    loadBundle().catch((error) => {
      console.error(error);
      updateStatus(error instanceof Error ? error.message : 'Unable to load the editor.', 'error');
    });
  }, [loadBundle, updateStatus]);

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

  const updateDraftState = useCallback((nextWorksheet: Lab, nextRubric: RubricDefinition) => {
    setBundle((current) => {
      if (!current?.draftWorksheet || !current?.draftRubric) {
        return current;
      }

      return {
        ...current,
        draftWorksheet: {
          ...current.draftWorksheet,
          title: nextWorksheet.title,
          structure: nextWorksheet,
        },
        draftRubric: {
          ...current.draftRubric,
          rubric: syncRubricWithWorksheet(nextWorksheet, nextRubric),
        },
        summary: {
          ...current.summary,
          title: nextWorksheet.title,
        },
      };
    });
  }, []);

  const withDraft = useCallback((mutator: (worksheet: Lab, rubric: RubricDefinition) => void) => {
    if (!worksheet || !rubric) {
      return;
    }

    const nextWorksheet = deepClone(worksheet);
    const nextRubric = deepClone(rubric);
    mutator(nextWorksheet, nextRubric);
    updateDraftState(nextWorksheet, nextRubric);
  }, [rubric, updateDraftState, worksheet]);

  const persistDraft = async () => {
    if (!worksheet || !rubric) {
      return;
    }
    setIsWorking(true);
    setStatus(null);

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
      setBundle(syncBundleForEditor(data));
      setDeletedItems([]);
      updateStatus('Draft saved.', 'success');
    } catch (error) {
      updateStatus(error instanceof Error ? error.message : 'Unable to save the draft.', 'error');
    } finally {
      setIsWorking(false);
    }
  };

  const handlePublish = async () => {
    setIsWorking(true);
    setStatus(null);
    try {
      const response = await fetch(`/api/admin/labs/${labId}/publish`, { method: 'POST' });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Unable to publish the draft.');
      }
      setBundle(syncBundleForEditor(data));
      setDeletedItems([]);
      updateStatus('Draft published to the live worksheet.', 'success');
    } catch (error) {
      updateStatus(error instanceof Error ? error.message : 'Unable to publish the draft.', 'error');
    } finally {
      setIsWorking(false);
    }
  };

  const handleRollback = async () => {
    setIsWorking(true);
    setStatus(null);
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
      setBundle(syncBundleForEditor(data));
      setDeletedItems([]);
      updateStatus('Rolled back to the previous published version.', 'success');
    } catch (error) {
      updateStatus(error instanceof Error ? error.message : 'Unable to rollback.', 'error');
    } finally {
      setIsWorking(false);
    }
  };

  const handleImportYaml = async () => {
    setIsWorking(true);
    setStatus(null);
    try {
      const response = await fetch(`/api/admin/labs/${labId}/import-yaml`, { method: 'POST' });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Unable to import the YAML rubric.');
      }
      setBundle(syncBundleForEditor(data));
      updateStatus('Imported the published YAML rubric into the draft.', 'success');
    } catch (error) {
      updateStatus(error instanceof Error ? error.message : 'Unable to import YAML.', 'error');
    } finally {
      setIsWorking(false);
    }
  };

  const handleExportYaml = async () => {
    setIsWorking(true);
    setStatus(null);
    try {
      const response = await fetch(`/api/admin/labs/${labId}/export-yaml`, { method: 'POST' });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Unable to export the published rubric.');
      }
      updateStatus(`Published rubric exported to ${data.filePath}.`, 'success');
    } catch (error) {
      updateStatus(error instanceof Error ? error.message : 'Unable to export YAML.', 'error');
    } finally {
      setIsWorking(false);
    }
  };

  const handleUploadSyllabus = async () => {
    if (!syllabusFile) {
      updateStatus('Choose a syllabus file before uploading.', 'error');
      return;
    }

    setIsWorking(true);
    setStatus(null);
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
      updateStatus('Syllabus uploaded and activated.', 'success');
    } catch (error) {
      updateStatus(error instanceof Error ? error.message : 'Unable to upload the syllabus.', 'error');
    } finally {
      setIsWorking(false);
    }
  };

  const handleUploadAsset = async (file: File, sectionId: string, expectationId: string) => {
    setIsWorking(true);
    setStatus(null);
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
      updateStatus(`Uploaded ${file.name}. Save the draft to preserve the new asset links.`, 'success');
    } catch (error) {
      updateStatus(error instanceof Error ? error.message : 'Unable to upload the asset.', 'error');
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
    updateStatus(`Restored ${item.kind} "${item.label}".`, 'info');
  };

  const isSameTarget = (left: InspectorTarget, right: InspectorTarget) => {
    if (!left || !right || left.type !== right.type) {
      return false;
    }
    if (left.type === 'worksheet' && right.type === 'worksheet') {
      return true;
    }
    if ((left.type === 'section' && right.type === 'section') || (left.type === 'rubric' && right.type === 'rubric')) {
      return left.sectionId === right.sectionId;
    }
    if (left.type === 'field' && right.type === 'field') {
      return left.sectionId === right.sectionId && left.fieldId === right.fieldId;
    }
    return false;
  };

  const toggleInspector = (target: InspectorTarget) => {
    setInspectorTarget((current) => (isSameTarget(current, target) ? null : target));
  };

  const moveSectionUp = (index: number) => {
    withDraft((ws) => {
      if (index > 0) {
        [ws.sections[index - 1], ws.sections[index]] = [ws.sections[index], ws.sections[index - 1]];
      }
    });
  };

  const moveSectionDown = (index: number) => {
    withDraft((ws) => {
      if (index < ws.sections.length - 1) {
        [ws.sections[index + 1], ws.sections[index]] = [ws.sections[index], ws.sections[index + 1]];
      }
    });
  };

  const deleteSection = (index: number) => {
    withDraft((ws) => {
      const [removed] = ws.sections.splice(index, 1);
      if (removed) {
        setDeletedItems((cur) => [
          ...cur,
          { id: uid('deleted_section'), label: removed.title, kind: 'section', data: removed, index },
        ]);
      }
    });
    setInspectorTarget(null);
  };

  const addSection = () => {
    const newSection: LabSection = {
      id: uid('sec'),
      title: `New Section ${worksheet?.sections.length ? worksheet.sections.length + 1 : 1}`,
      description: 'Describe the purpose of this section.',
      fields: [{ id: uid('field'), label: 'New question', type: 'textarea', required: true }],
    };
    withDraft((nextWorksheet, nextRubric) => {
      nextWorksheet.sections.push(newSection);
      nextRubric.sections.push(createRubricSection(newSection));
    });
    setInspectorTarget({ type: 'section', sectionId: newSection.id });
  };

  const handleSectionDrop = (toIndex: number) => {
    if (dragIndex === null || dragIndex === toIndex) {
      setDragIndex(null);
      setDragOverIndex(null);
      return;
    }
    withDraft((ws) => {
      const [moved] = ws.sections.splice(dragIndex, 1);
      ws.sections.splice(toIndex, 0, moved);
    });
    setDragIndex(null);
    setDragOverIndex(null);
    updateStatus('Section order updated. Save the draft to keep the new structure.', 'info');
  };

  const isSectionSelected = (sectionId: string) => {
    if (!inspectorTarget) {
      return false;
    }
    if (inspectorTarget.type === 'section' || inspectorTarget.type === 'rubric') {
      return inspectorTarget.sectionId === sectionId;
    }
    if (inspectorTarget.type === 'field') {
      return inspectorTarget.sectionId === sectionId;
    }
    return false;
  };

  const isFieldSelected = (sectionId: string, fieldId: string) =>
    inspectorTarget?.type === 'field' && inspectorTarget.sectionId === sectionId && inspectorTarget.fieldId === fieldId;

  const renderEditButton = (target: InspectorTarget, label: string, icon = '✎') => (
    <button
      type="button"
      className={styles.editIconButton}
      onClick={() => toggleInspector(target)}
      aria-label={label}
      aria-expanded={isSameTarget(inspectorTarget, target)}
      title={label}
    >
      <span aria-hidden="true">{icon}</span>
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
            onChange={(event) => {
              const previousId = field.id;
              const nextValue = event.target.value;
              withDraft((nextWorksheet) => {
                nextWorksheet.sections[sectionIndex].fields[fieldIndex].id = nextValue;
              });
              setInspectorTarget((current) =>
                current?.type === 'field' && current.sectionId === section.id && current.fieldId === previousId
                  ? { ...current, fieldId: nextValue }
                  : current,
              );
            }}
          />
        </div>
        <div>
          <label className={styles.label}>Field type</label>
          <select
            className={styles.select}
            value={field.type}
            onChange={(event) =>
              withDraft((nextWorksheet) => {
                applyFieldTypeDefaults(
                  nextWorksheet.sections[sectionIndex].fields[fieldIndex],
                  event.target.value as LabField['type'],
                );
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
          type="button"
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
          type="button"
          onClick={() => {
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
            });
            setInspectorTarget(null);
          }}
        >
          Delete field
        </button>
      </div>
    </div>
  );

  const renderRubricPanel = (sectionId: string) => {
    const section = worksheet!.sections.find((s) => s.id === sectionId);
    const rubricSection = rubric!.sections.find((s) => s.id === sectionId);
    if (!section) {
      return <div className={styles.emptyState}>This section is no longer available.</div>;
    }
    if (!rubricSection) {
      return (
        <div className={styles.inlineEditorPanel}>
          <div className={styles.rubricPanelHeader}>
            <div>
              <span className={styles.rubricPanelEyebrow}>Inspector</span>
              <h3 className={styles.rubricPanelTitle}>{section.title}</h3>
            </div>
            <button className={styles.rubricCloseButton} onClick={() => setInspectorTarget(null)} title="Close">✕</button>
          </div>
          <div className={styles.emptyState}>
            This section does not have rubric settings yet. Save the draft once to regenerate rubric sections from the worksheet.
          </div>
        </div>
      );
    }
    const hasWhiteboard = section.fields.some((f) => f.type === 'whiteboard');
    const hasTableField = section.fields.some((f) => f.type === 'table');

    return (
      <div className={styles.inlineEditorPanel}>
        <div className={styles.rubricPanelHeader}>
          <div>
            <span className={styles.rubricPanelEyebrow}>Inspector</span>
            <h3 className={styles.rubricPanelTitle}>{section.title} rubric</h3>
          </div>
          <button className={styles.rubricCloseButton} onClick={() => setInspectorTarget(null)} title="Close">✕</button>
        </div>

        <div className={styles.rubricConfig}>
          <div>
            <label className={styles.label}>Points</label>
            <input
              className={styles.input}
              type="number"
              min="0"
              step="0.5"
              value={rubricSection.pointsPossible}
              onChange={(event) =>
                withDraft((_ws, nextRubric) => {
                  const t = nextRubric.sections.find((item) => item.id === sectionId);
                  if (t) t.pointsPossible = Number(event.target.value) || 0;
                })
              }
            />
          </div>
          <div>
            <label className={styles.label}>Field keys</label>
            <textarea
              className={`${styles.textarea} ${styles.compactTextarea}`}
              value={rubricSection.keys.join(', ')}
              onChange={(event) =>
                withDraft((_ws, nextRubric) => {
                  const t = nextRubric.sections.find((item) => item.id === sectionId);
                  if (t) t.keys = event.target.value.split(',').map((v) => v.trim()).filter(Boolean);
                })
              }
            />
          </div>
        </div>

        <div className={styles.rubricSubheader}>
          <span>Criteria</span>
          <button
            className={styles.smallButton}
            type="button"
            onClick={() => withDraft((_ws, nextRubric) => { nextRubric.sections.find((item) => item.id === sectionId)?.criteria.push(createCriterion()); })}
          >
            + Add
          </button>
        </div>

        {hasTableField ? (
          <div className={styles.rubricTableWrapper}>
            {rubricSection.criteria.length > 0 ? (
              <table className={styles.rubricTableEditor}>
                <thead>
                  <tr>
                    <th>Rule</th>
                    <th>Label</th>
                    <th>Points</th>
                    <th>Feedback</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {rubricSection.criteria.map((criterion, ci) => (
                    <tr key={criterion.id}>
                      <td>
                        <select
                          className={styles.conditionSelect}
                          value={criterion.conditionType}
                          onChange={(event) =>
                            withDraft((_ws, nextRubric) => {
                              const t = nextRubric.sections.find((item) => item.id === sectionId)?.criteria[ci];
                              if (t) t.conditionType = event.target.value as RubricConditionType;
                            })
                          }
                        >
                          {CONDITION_TYPES.map((type) => (
                            <option key={type} value={type}>{CONDITION_LABELS[type]}</option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <input
                          className={styles.criterionInput}
                          placeholder="Criterion label"
                          value={criterion.label}
                          onChange={(event) =>
                            withDraft((_ws, nextRubric) => {
                              const t = nextRubric.sections.find((item) => item.id === sectionId)?.criteria[ci];
                              if (t) t.label = event.target.value;
                            })
                          }
                        />
                        {criterion.conditionType === 'keyword_or_concept_match' || (criterion.keywords && criterion.keywords.length > 0) ? (
                          <input
                            className={styles.criterionInput}
                            placeholder="Keywords, comma-separated"
                            value={criterion.keywords?.join(', ') || ''}
                            onChange={(event) =>
                              withDraft((_ws, nextRubric) => {
                                const t = nextRubric.sections.find((item) => item.id === sectionId)?.criteria[ci];
                                if (t) t.keywords = event.target.value.split(',').map((v) => v.trim()).filter(Boolean);
                              })
                            }
                          />
                        ) : null}
                      </td>
                      <td>
                        <input
                          className={styles.ptsInput}
                          type="number"
                          min="0"
                          step="0.5"
                          title="Points"
                          value={criterion.points}
                          onChange={(event) =>
                            withDraft((_ws, nextRubric) => {
                              const t = nextRubric.sections.find((item) => item.id === sectionId)?.criteria[ci];
                              if (t) t.points = Number(event.target.value) || 0;
                            })
                          }
                        />
                        {criterion.conditionType === 'n_of_m_parts_present' ? (
                          <div className={styles.criterionCounts}>
                            <input
                              className={styles.ptsInput}
                              type="number"
                              placeholder="Req"
                              title="Required count"
                              value={criterion.requiredCount ?? ''}
                              onChange={(event) =>
                                withDraft((_ws, nextRubric) => {
                                  const t = nextRubric.sections.find((item) => item.id === sectionId)?.criteria[ci];
                                  if (t) t.requiredCount = event.target.value ? Number(event.target.value) : null;
                                })
                              }
                            />
                            <span className={styles.criterionCountsOf}>of</span>
                            <input
                              className={styles.ptsInput}
                              type="number"
                              placeholder="Total"
                              title="Total count"
                              value={criterion.totalCount ?? ''}
                              onChange={(event) =>
                                withDraft((_ws, nextRubric) => {
                                  const t = nextRubric.sections.find((item) => item.id === sectionId)?.criteria[ci];
                                  if (t) t.totalCount = event.target.value ? Number(event.target.value) : null;
                                })
                              }
                            />
                          </div>
                        ) : null}
                        {criterion.conditionType === 'numeric_range' ? (
                          <div className={styles.criterionCounts}>
                            <input
                              className={styles.ptsInput}
                              type="number"
                              placeholder="Min"
                              value={criterion.minValue ?? ''}
                              onChange={(event) =>
                                withDraft((_ws, nextRubric) => {
                                  const t = nextRubric.sections.find((item) => item.id === sectionId)?.criteria[ci];
                                  if (t) t.minValue = event.target.value ? Number(event.target.value) : null;
                                })
                              }
                            />
                            <span className={styles.criterionCountsOf}>to</span>
                            <input
                              className={styles.ptsInput}
                              type="number"
                              placeholder="Max"
                              value={criterion.maxValue ?? ''}
                              onChange={(event) =>
                                withDraft((_ws, nextRubric) => {
                                  const t = nextRubric.sections.find((item) => item.id === sectionId)?.criteria[ci];
                                  if (t) t.maxValue = event.target.value ? Number(event.target.value) : null;
                                })
                              }
                            />
                          </div>
                        ) : null}
                      </td>
                      <td>
                        <textarea
                          className={styles.criterionTextarea}
                          placeholder="Feedback shown to student"
                          value={criterion.feedbackText}
                          onChange={(event) =>
                            withDraft((_ws, nextRubric) => {
                              const t = nextRubric.sections.find((item) => item.id === sectionId)?.criteria[ci];
                              if (t) t.feedbackText = event.target.value;
                            })
                          }
                        />
                      </td>
                      <td>
                        <button
                          className={styles.deleteIconButton}
                          type="button"
                          title="Delete"
                          onClick={() => withDraft((_ws, nextRubric) => { nextRubric.sections.find((item) => item.id === sectionId)?.criteria.splice(ci, 1); })}
                        >
                          ×
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className={styles.emptyState}>No criteria yet.</div>
            )}
          </div>
        ) : (
          <div className={styles.criterionList}>
            {rubricSection.criteria.map((criterion, ci) => (
              <div key={criterion.id} className={styles.criterionCard}>
                <div className={styles.criterionTopRow}>
                  <select
                    className={styles.conditionSelect}
                    value={criterion.conditionType}
                    onChange={(event) =>
                      withDraft((_ws, nextRubric) => {
                        const t = nextRubric.sections.find((item) => item.id === sectionId)?.criteria[ci];
                        if (t) t.conditionType = event.target.value as RubricConditionType;
                      })
                    }
                  >
                    {CONDITION_TYPES.map((type) => (
                      <option key={type} value={type}>{CONDITION_LABELS[type]}</option>
                    ))}
                  </select>
                  <input
                    className={styles.ptsInput}
                    type="number"
                    min="0"
                    step="0.5"
                    title="Points"
                    value={criterion.points}
                    onChange={(event) =>
                      withDraft((_ws, nextRubric) => {
                        const t = nextRubric.sections.find((item) => item.id === sectionId)?.criteria[ci];
                        if (t) t.points = Number(event.target.value) || 0;
                      })
                    }
                  />
                  <button
                    className={styles.deleteIconButton}
                    type="button"
                    title="Delete"
                    onClick={() => withDraft((_ws, nextRubric) => { nextRubric.sections.find((item) => item.id === sectionId)?.criteria.splice(ci, 1); })}
                  >
                    ×
                  </button>
                </div>
                <input
                  className={styles.criterionInput}
                  placeholder="Criterion label"
                  value={criterion.label}
                  onChange={(event) =>
                    withDraft((_ws, nextRubric) => {
                      const t = nextRubric.sections.find((item) => item.id === sectionId)?.criteria[ci];
                      if (t) t.label = event.target.value;
                    })
                  }
                />
                <textarea
                  className={styles.criterionTextarea}
                  placeholder="Feedback shown to student"
                  value={criterion.feedbackText}
                  onChange={(event) =>
                    withDraft((_ws, nextRubric) => {
                      const t = nextRubric.sections.find((item) => item.id === sectionId)?.criteria[ci];
                      if (t) t.feedbackText = event.target.value;
                    })
                  }
                />
                {criterion.conditionType === 'keyword_or_concept_match' || (criterion.keywords && criterion.keywords.length > 0) ? (
                  <input
                    className={styles.criterionInput}
                    placeholder="Keywords, comma-separated"
                    value={criterion.keywords?.join(', ') || ''}
                    onChange={(event) =>
                      withDraft((_ws, nextRubric) => {
                        const t = nextRubric.sections.find((item) => item.id === sectionId)?.criteria[ci];
                        if (t) t.keywords = event.target.value.split(',').map((v) => v.trim()).filter(Boolean);
                      })
                    }
                  />
                ) : null}
                {criterion.conditionType === 'n_of_m_parts_present' ? (
                  <div className={styles.criterionCounts}>
                    <input
                      className={styles.ptsInput}
                      type="number"
                      placeholder="Req"
                      title="Required count"
                      value={criterion.requiredCount ?? ''}
                      onChange={(event) =>
                        withDraft((_ws, nextRubric) => {
                          const t = nextRubric.sections.find((item) => item.id === sectionId)?.criteria[ci];
                          if (t) t.requiredCount = event.target.value ? Number(event.target.value) : null;
                        })
                      }
                    />
                    <span className={styles.criterionCountsOf}>of</span>
                    <input
                      className={styles.ptsInput}
                      type="number"
                      placeholder="Total"
                      title="Total count"
                      value={criterion.totalCount ?? ''}
                      onChange={(event) =>
                        withDraft((_ws, nextRubric) => {
                          const t = nextRubric.sections.find((item) => item.id === sectionId)?.criteria[ci];
                          if (t) t.totalCount = event.target.value ? Number(event.target.value) : null;
                        })
                      }
                    />
                  </div>
                ) : null}
                {criterion.conditionType === 'numeric_range' ? (
                  <div className={styles.criterionCounts}>
                    <input
                      className={styles.ptsInput}
                      type="number"
                      placeholder="Min"
                      value={criterion.minValue ?? ''}
                      onChange={(event) =>
                        withDraft((_ws, nextRubric) => {
                          const t = nextRubric.sections.find((item) => item.id === sectionId)?.criteria[ci];
                          if (t) t.minValue = event.target.value ? Number(event.target.value) : null;
                        })
                      }
                    />
                    <span className={styles.criterionCountsOf}>to</span>
                    <input
                      className={styles.ptsInput}
                      type="number"
                      placeholder="Max"
                      value={criterion.maxValue ?? ''}
                      onChange={(event) =>
                        withDraft((_ws, nextRubric) => {
                          const t = nextRubric.sections.find((item) => item.id === sectionId)?.criteria[ci];
                          if (t) t.maxValue = event.target.value ? Number(event.target.value) : null;
                        })
                      }
                    />
                  </div>
                ) : null}
              </div>
            ))}
            {rubricSection.criteria.length === 0 ? <div className={styles.emptyState}>No criteria yet.</div> : null}
          </div>
        )}

        {hasWhiteboard || rubricSection.imageExpectations.length > 0 ? (
          <>
            <div className={styles.rubricSubheader}>
              <span>Image expectations</span>
              <button
                className={styles.smallButton}
                type="button"
                onClick={() => withDraft((_ws, nextRubric) => { nextRubric.sections.find((item) => item.id === sectionId)?.imageExpectations.push(createImageExpectation()); })}
              >
                + Add
              </button>
            </div>
            <div className={styles.expectationList}>
              {rubricSection.imageExpectations.map((expectation, ei) => {
                const relatedAssets = assets.filter((asset) => expectation.referenceAssetIds.includes(asset.id));
                return (
                  <div key={expectation.id} className={styles.criterionCard}>
                    <div className={styles.criterionTopRow}>
                      <input
                        className={styles.criterionInput}
                        style={{ flex: 1 }}
                        placeholder="Label"
                        value={expectation.label}
                        onChange={(event) =>
                          withDraft((_ws, nextRubric) => {
                            const t = nextRubric.sections.find((item) => item.id === sectionId)?.imageExpectations[ei];
                            if (t) t.label = event.target.value;
                          })
                        }
                      />
                      <select
                        className={styles.conditionSelect}
                        style={{ flex: '0 0 auto' }}
                        value={expectation.strictness}
                        onChange={(event) =>
                          withDraft((_ws, nextRubric) => {
                            const t = nextRubric.sections.find((item) => item.id === sectionId)?.imageExpectations[ei];
                            if (t) t.strictness = event.target.value as ImageExpectation['strictness'];
                          })
                        }
                      >
                        <option value="low">Low</option>
                        <option value="medium">Medium</option>
                        <option value="high">High</option>
                      </select>
                      <button
                        className={styles.deleteIconButton}
                        type="button"
                        title="Delete"
                        onClick={() => withDraft((_ws, nextRubric) => { nextRubric.sections.find((item) => item.id === sectionId)?.imageExpectations.splice(ei, 1); })}
                      >
                        ×
                      </button>
                    </div>
                    <textarea
                      className={styles.criterionTextarea}
                      placeholder="Expected diagram description"
                      value={expectation.textDescription}
                      onChange={(event) =>
                        withDraft((_ws, nextRubric) => {
                          const t = nextRubric.sections.find((item) => item.id === sectionId)?.imageExpectations[ei];
                          if (t) t.textDescription = event.target.value;
                        })
                      }
                    />
                    <input
                      className={styles.criterionInput}
                      placeholder="Required elements"
                      value={expectation.requiredElements || ''}
                      onChange={(event) =>
                        withDraft((_ws, nextRubric) => {
                          const t = nextRubric.sections.find((item) => item.id === sectionId)?.imageExpectations[ei];
                          if (t) t.requiredElements = event.target.value;
                        })
                      }
                    />
                    <div className={styles.uploadRow} style={{ marginTop: '0.5rem' }}>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          if (file) { handleUploadAsset(file, section.id, expectation.id); event.target.value = ''; }
                        }}
                      />
                    </div>
                    {relatedAssets.length > 0 ? (
                      <div className={styles.linkRow} style={{ marginTop: '0.5rem' }}>
                        {relatedAssets.map((asset) => (
                          <a key={asset.id} className={styles.link} href={asset.storageUrl || '#'} target="_blank" rel="noreferrer">{asset.fileName}</a>
                        ))}
                      </div>
                    ) : null}
                  </div>
                );
              })}
              {rubricSection.imageExpectations.length === 0 ? <div className={styles.emptyState}>No image expectations defined.</div> : null}
            </div>
          </>
        ) : null}
      </div>
    );
  };

  const renderSectionEditor = (section: LabSection, sectionIndex: number) => (
    <div className={styles.inlineEditorPanel}>
      <div className={styles.rubricPanelHeader}>
        <div>
          <span className={styles.rubricPanelEyebrow}>Inspector</span>
          <h3 className={styles.rubricPanelTitle}>{section.title}</h3>
        </div>
        <button className={styles.rubricCloseButton} onClick={() => setInspectorTarget(null)} title="Close">✕</button>
      </div>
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
            onChange={(event) => {
              const previousId = section.id;
              const nextValue = event.target.value;
              withDraft((nextWorksheet, nextRubric) => {
                nextWorksheet.sections[sectionIndex].id = nextValue;
                const targetSection = nextRubric.sections.find((item) => item.id === previousId);
                if (targetSection) {
                  targetSection.id = nextValue;
                }
              });
              setInspectorTarget((current) => {
                if (!current || current.type === 'worksheet') {
                  return current;
                }
                if (current.type === 'section' && current.sectionId === previousId) {
                  return { ...current, sectionId: nextValue };
                }
                if (current.type === 'rubric' && current.sectionId === previousId) {
                  return { ...current, sectionId: nextValue };
                }
                if (current.type === 'field' && current.sectionId === previousId) {
                  return { ...current, sectionId: nextValue };
                }
                return current;
              });
            }}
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
      <div className={styles.linkRow} style={{ marginTop: '0.85rem' }}>
        <button className={styles.smallButton} type="button" disabled={sectionIndex === 0} onClick={() => moveSectionUp(sectionIndex)}>
          Move up
        </button>
        <button
          className={styles.smallButton}
          type="button"
          disabled={sectionIndex === worksheet!.sections.length - 1}
          onClick={() => moveSectionDown(sectionIndex)}
        >
          Move down
        </button>
        <button className={styles.dangerButton} type="button" onClick={() => deleteSection(sectionIndex)}>
          Delete section
        </button>
      </div>
    </div>
  );

  const renderWorksheetEditor = () => (
    <div className={styles.inlineEditorPanel}>
      <div className={styles.rubricPanelHeader}>
        <div>
          <span className={styles.rubricPanelEyebrow}>Inspector</span>
          <h3 className={styles.rubricPanelTitle}>Worksheet</h3>
        </div>
        <button className={styles.rubricCloseButton} onClick={() => setInspectorTarget(null)} title="Close">✕</button>
      </div>
      <label className={styles.label}>Worksheet title</label>
      <input
        className={styles.input}
        value={worksheet!.title}
        onChange={(event) =>
          withDraft((nextWorksheet, nextRubric) => {
            nextWorksheet.title = event.target.value;
            nextRubric.courseTitle = event.target.value;
          })
        }
      />
      <p className={styles.statusNote} style={{ marginTop: '0.75rem' }}>
        Document-level settings stay minimal here so the worksheet remains the primary surface.
      </p>
    </div>
  );

  const renderInspectorContent = () => {
    if (!inspectorTarget) {
      return (
        <div className={styles.emptyInspector}>
          <span className={styles.rubricPanelEyebrow}>Inspector</span>
          <h3 className={styles.rubricPanelTitle}>Select something to edit</h3>
          <p className={styles.statusNote}>
            Use the edit controls on the worksheet or open a rubric to make focused changes without expanding the whole page.
          </p>
        </div>
      );
    }

    if (inspectorTarget.type === 'worksheet') {
      return renderWorksheetEditor();
    }

    if (inspectorTarget.type === 'section') {
      const sectionIndex = worksheet!.sections.findIndex((section) => section.id === inspectorTarget.sectionId);
      if (sectionIndex < 0) {
        return <div className={styles.emptyState}>This section is no longer available.</div>;
      }
      return renderSectionEditor(worksheet!.sections[sectionIndex], sectionIndex);
    }

    if (inspectorTarget.type === 'field') {
      const sectionIndex = worksheet!.sections.findIndex((section) => section.id === inspectorTarget.sectionId);
      if (sectionIndex < 0) {
        return <div className={styles.emptyState}>This field is no longer available.</div>;
      }
      const fieldIndex = worksheet!.sections[sectionIndex].fields.findIndex((field) => field.id === inspectorTarget.fieldId);
      if (fieldIndex < 0) {
        return <div className={styles.emptyState}>This field is no longer available.</div>;
      }
      return renderFieldEditor(worksheet!.sections[sectionIndex], sectionIndex, worksheet!.sections[sectionIndex].fields[fieldIndex], fieldIndex);
    }

    return renderRubricPanel(inspectorTarget.sectionId);
  };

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
        ← Back to dashboard
      </Link>

      <section className={styles.commandBar}>
        <div className={styles.commandBarMain}>
          <span className={styles.eyebrow}>Worksheet Authoring</span>
          <div className={styles.titleRow}>
            <h1 className={styles.title}>{bundle.summary.title}</h1>
          </div>
          <div className={styles.commandBarMetaRow}>
            <span className={styles.statusChip}>{isWorking ? 'Updating workspace' : 'Draft ready'}</span>
            <span className={styles.metaChip}>Draft v{bundle.draftWorksheet?.versionNumber ?? '—'}</span>
            <span className={styles.metaChip}>Published v{bundle.publishedWorksheet?.versionNumber ?? '—'}</span>
            <span className={styles.metaChip}>
              {diffSummary > 0 ? `${diffSummary} unpublished change${diffSummary !== 1 ? 's' : ''}` : 'No unpublished changes'}
            </span>
            {bundle.summary.lastEditedBy ? <span className={styles.metaChip}>Last edited by {bundle.summary.lastEditedBy}</span> : null}
            {bundle.summary.publishedBy ? <span className={styles.metaChip}>Published by {bundle.summary.publishedBy}</span> : null}
          </div>
          <p className={styles.commandBarNote}>
            Edit the worksheet in context, keep structure in the rail, and use the inspector for focused field and rubric changes.
          </p>
        </div>
        <div className={styles.actions}>
          <button
            className={styles.secondaryButton}
            disabled={isWorking}
            onClick={() =>
              loadBundle()
                .then(() => updateStatus('Authoring workspace refreshed.', 'info'))
                .catch((error) => {
                  updateStatus(error instanceof Error ? error.message : 'Unable to refresh the authoring workspace.', 'error');
                })
            }
            title="Reload draft bundle"
          >
            Refresh
          </button>
          <button className={styles.secondaryButton} disabled={isWorking} onClick={persistDraft} title="Save changes without publishing">
            {isWorking ? 'Working...' : 'Save draft'}
          </button>
          <button className={styles.primaryButton} disabled={isWorking} onClick={handlePublish} title="Publish the current draft">
            Publish
          </button>
          <details className={styles.actionMenu}>
            <summary className={styles.ghostButton}>More</summary>
            <div className={styles.actionMenuPanel}>
              <Link className={styles.ghostButton} href={`/admin/labs/${labId}/preview`}>
                Preview draft ↗
              </Link>
              <Link className={styles.ghostButton} href={`/admin/labs/${labId}/history`}>
                Activity history ↗
              </Link>
              <button className={styles.ghostButton} disabled={isWorking} onClick={handleImportYaml}>
                Import YAML
              </button>
              <button className={styles.ghostButton} disabled={isWorking} onClick={handleExportYaml}>
                Export YAML
              </button>
              <button className={styles.dangerButton} disabled={isWorking} onClick={handleRollback}>
                Roll back
              </button>
            </div>
          </details>
        </div>
      </section>

      {status ? (
        <div className={`${styles.statusBanner} ${styles[`statusBanner${status.tone[0].toUpperCase()}${status.tone.slice(1)}`]}`}>
          <span className={styles.statusBannerLabel}>{status.tone === 'error' ? 'Issue' : status.tone === 'success' ? 'Updated' : 'Notice'}</span>
          <span>{status.message}</span>
        </div>
      ) : null}

      <div className={styles.grid}>
        <aside className={styles.sidebar}>
          <h2 className={styles.sidebarTitle}>Sections</h2>
          <div className={styles.sectionList}>
            {worksheet.sections.map((section, sectionIndex) => {
              const pts = rubric.sections.find((item) => item.id === section.id)?.pointsPossible || 0;
              const isDragging = dragIndex === sectionIndex;
              const isDragOver = dragOverIndex === sectionIndex && dragIndex !== sectionIndex;
              return (
                <div
                  key={section.id}
                  className={[
                    styles.sidebarNavItem,
                    isSectionSelected(section.id) ? styles.sidebarNavItemActive : '',
                    isDragging ? styles.dragging : '',
                    isDragOver ? styles.dragOver : '',
                  ].filter(Boolean).join(' ')}
                  draggable
                  onDragStart={() => setDragIndex(sectionIndex)}
                  onDragOver={(e) => { e.preventDefault(); setDragOverIndex(sectionIndex); }}
                  onDrop={() => handleSectionDrop(sectionIndex)}
                  onDragEnd={() => { setDragIndex(null); setDragOverIndex(null); }}
                >
                  <span className={styles.dragHandle} aria-hidden="true">⠿</span>
                  <span className={styles.sidebarNavItemTitle}>{section.title}</span>
                  {inspectorTarget?.type === 'section' && inspectorTarget.sectionId === section.id ? (
                    <span className={styles.pill}>{pts} pts</span>
                  ) : null}
                  <div className={styles.sidebarNavArrows}>
                    <button
                      className={styles.arrowButton}
                      onClick={() => setInspectorTarget({ type: 'section', sectionId: section.id })}
                      title="Open section settings"
                    >
                      ✎
                    </button>
                    <button
                      className={styles.arrowButton}
                      onClick={() => moveSectionUp(sectionIndex)}
                      disabled={sectionIndex === 0}
                      title="Move up"
                    >
                      ▲
                    </button>
                    <button
                      className={styles.arrowButton}
                      onClick={() => moveSectionDown(sectionIndex)}
                      disabled={sectionIndex === worksheet.sections.length - 1}
                      title="Move down"
                    >
                      ▼
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <button className={styles.addSectionButton} onClick={addSection}>
            + Add section
          </button>

          <details className={styles.sidebarDisclosure}>
            <summary>
              Recently removed{deletedItems.length > 0 ? ` (${deletedItems.length})` : ''}
            </summary>
            <div className={styles.disclosureBody}>
              {deletedItems.length === 0 ? (
                <div className={styles.emptyState}>Nothing removed yet.</div>
              ) : (
                deletedItems.map((item) => (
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
                ))
              )}
            </div>
          </details>

          <details className={styles.sidebarDisclosure}>
            <summary>Syllabus</summary>
            <div className={styles.disclosureBody}>
              <input
                className={styles.input}
                type="file"
                accept=".pdf,.doc,.docx"
                onChange={(event) => setSyllabusFile(event.target.files?.[0] || null)}
              />
              <button className={styles.secondaryButton} disabled={isWorking} onClick={handleUploadSyllabus}>
                Upload and activate
              </button>
              {bundle.syllabusDocuments.map((document: SyllabusDocumentVersion) => (
                <div key={document.id} className={styles.syllabusCard}>
                  <strong>{document.fileName}</strong>
                  <div className={styles.historyMeta}>
                    <span>v{document.versionNumber}</span>
                    <span>{document.status}</span>
                    <span>{document.createdBy || 'Unknown'}</span>
                  </div>
                  {document.storageUrl ? (
                    <a className={styles.link} href={document.storageUrl} target="_blank" rel="noreferrer">
                      Open ↗
                    </a>
                  ) : null}
                </div>
              ))}
              {bundle.syllabusDocuments.length === 0 ? (
                <div className={styles.emptyState}>No syllabus uploaded yet.</div>
              ) : null}
            </div>
          </details>
        </aside>

        <section className={styles.stack}>
          <div className={styles.documentCanvas}>
            <div className={styles.documentHeader}>
              <span className={styles.documentEyebrow}>Student worksheet preview</span>
              <div className={styles.documentHeadingRow}>
                <div>
                  <h2 className={styles.documentTitle}>{worksheet.title}</h2>
                  <p className={styles.documentIntro}>
                    Worksheet-first authoring keeps content readable while routing details into the inspector.
                  </p>
                </div>
                {renderEditButton({ type: 'worksheet' }, 'Edit worksheet title', 'T')}
              </div>
            </div>

            {worksheet.sections.map((section, sectionIndex) => {
              const rubricSection = rubric.sections.find((item) => item.id === section.id) || createRubricSection(section);
              return (
                <article
                  key={section.id}
                  className={[
                    styles.documentSection,
                    isSectionSelected(section.id) ? styles.documentSectionActive : '',
                  ].filter(Boolean).join(' ')}
                >
                  <div className={styles.documentSectionHeader}>
                    <div className={styles.documentSectionHeading}>
                      <div className={styles.documentTitleAction}>
                        <h3 className={styles.documentSectionTitle}>{section.title}</h3>
                        {renderEditButton({ type: 'section', sectionId: section.id }, `Edit ${section.title}`)}
                      </div>
                      {section.description ? (
                        <p className={styles.documentSectionDescription}>{section.description}</p>
                      ) : null}
                    </div>
                    <div className={styles.documentSectionMeta}>
                      <span className={styles.pill}>{rubricSection.pointsPossible} pts</span>
                      <button
                        type="button"
                        className={`${styles.secondaryButton}${inspectorTarget?.type === 'rubric' && inspectorTarget.sectionId === section.id ? ` ${styles.rubricActiveButton}` : ''}`}
                        onClick={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                          toggleInspector({ type: 'rubric', sectionId: section.id });
                        }}
                      >
                        Rubric
                      </button>
                    </div>
                  </div>

                  <div className={styles.documentFieldList}>
                    {section.fields.map((field) => {
                      return (
                        <div
                          key={field.id}
                          className={[
                            styles.documentFieldCard,
                            isFieldSelected(section.id, field.id) ? styles.documentFieldCardActive : '',
                          ].filter(Boolean).join(' ')}
                        >
                          {field.type === 'content' ? (
                            <>
                              <div className={styles.documentFieldToolbar}>
                                <span className={styles.contentFieldLabel}>Instruction</span>
                                {renderEditButton({ type: 'field', sectionId: section.id, fieldId: field.id }, 'Edit instruction')}
                              </div>
                              {renderFieldPreview(field)}
                            </>
                          ) : (
                            <>
                              <div className={styles.documentFieldHeader}>
                                <div className={styles.documentFieldLabelRow}>
                                  <label className={styles.documentFieldLabel}>{field.label}</label>
                                  <span className={styles.fieldTypeBadge}>{field.type}</span>
                                  {field.required ? <span className={styles.requiredTag}>required</span> : null}
                                </div>
                                {renderEditButton({ type: 'field', sectionId: section.id, fieldId: field.id }, `Edit ${field.label}`)}
                              </div>
                              {renderFieldPreview(field)}
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <button
                    className={styles.addFieldButton}
                    type="button"
                    onClick={() => {
                      const fieldId = uid('field');
                      withDraft((nextWorksheet) => {
                        nextWorksheet.sections[sectionIndex].fields.push({
                          id: fieldId,
                          label: `Question ${nextWorksheet.sections[sectionIndex].fields.length + 1}`,
                          type: 'textarea',
                          required: false,
                        });
                      });
                      setInspectorTarget({ type: 'field', sectionId: section.id, fieldId });
                    }}
                  >
                    + Add field
                  </button>
                </article>
              );
            })}
          </div>
        </section>

        <aside className={styles.rubricPanel}>{renderInspectorContent()}</aside>
      </div>
    </div>
  );
}
