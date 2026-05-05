'use client';

import Link from 'next/link';
import { use, useEffect, useState } from 'react';
import styles from '@/app/admin/admin.module.css';
import { AdminLabBundle } from '@/lib/admin/types';
import { LabField } from '@/lib/types';

interface PageProps {
  params: Promise<{ labId: string }>;
}

export default function AdminLabPreviewPage({ params }: PageProps) {
  const { labId } = use(params);
  const [bundle, setBundle] = useState<AdminLabBundle | null>(null);
  const [status, setStatus] = useState('');

  useEffect(() => {
    fetch(`/api/admin/labs/${labId}/draft`)
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.error || 'Unable to load preview.');
        }
        setBundle(data);
      })
      .catch((error) => {
        setStatus(error instanceof Error ? error.message : 'Unable to load preview.');
      });
  }, [labId]);

  const worksheet = bundle?.draftWorksheet?.structure;

  const renderFieldPreview = (field: LabField) => {
    if (field.type === 'content') {
      return <div className={styles.instructionPreview}>{field.label}</div>;
    }

    if (field.type === 'table' && field.tableConfig) {
      return (
        <div className={styles.previewTableWrapper}>
          <table className={styles.previewTable}>
            <thead>
              <tr>
                <th>{field.tableConfig.rowHeader || ''}</th>
                {field.tableConfig.columns.map((column, index) => (
                  <th key={`${field.id}-column-${index}`}>{column}</th>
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
            placeholder={field.explanationPlaceholder || 'Explain the sketch or reasoning shown above'}
          />
        </div>
      );
    }

    if (field.type === 'textarea' || field.type === 'equation') {
      return (
        <textarea
          className={`${styles.previewInput} ${styles.previewTextarea}`}
          readOnly
          tabIndex={-1}
          value=""
          placeholder={field.placeholder || field.helperText || 'Response area'}
        />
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

  return (
    <div className={styles.shell}>
      <Link className={styles.backLink} href={`/admin/labs/${labId}`}>
        Back to editor
      </Link>
      <section className={styles.hero}>
        <div>
          <span className={styles.eyebrow}>Draft Preview</span>
          <h1 className={styles.title}>{worksheet?.title || 'Loading preview'}</h1>
          <p className={styles.subtitle}>
            This shows the draft worksheet structure exactly as it will render to students after the next publish.
          </p>
        </div>
      </section>

      {status ? <div className={`${styles.statusBanner} ${styles.statusBannerError}`}>{status}</div> : null}

      <div className={styles.previewSectionList}>
        {worksheet?.sections.map((section) => (
          <section key={section.id} className={styles.previewCard}>
            <div className={styles.documentSectionHeader}>
              <div className={styles.documentSectionHeading}>
                <h2 className={styles.sectionTitle}>{section.title}</h2>
                <p className={styles.previewSectionDescription}>{section.description || 'No section description provided.'}</p>
              </div>
              <div className={styles.documentSectionMeta}>
                <span className={styles.metaChip}>{section.fields.length} field{section.fields.length === 1 ? '' : 's'}</span>
              </div>
            </div>
            <div className={styles.previewFieldGrid}>
              {section.fields.map((field) => (
                <div key={field.id} className={styles.documentFieldCard}>
                  {field.type === 'content' ? (
                    <>
                      <div className={styles.documentFieldToolbar}>
                        <span className={styles.contentFieldLabel}>Instruction</span>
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
                        <span className={styles.previewFieldMeta}>{field.id}</span>
                      </div>
                      {renderFieldPreview(field)}
                    </>
                  )}
                </div>
              ))}
            </div>
          </section>
        ))}

        {worksheet ? null : <div className={styles.emptyState}>Loading preview...</div>}
      </div>
    </div>
  );
}
