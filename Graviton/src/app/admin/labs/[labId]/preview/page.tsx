'use client';

import Link from 'next/link';
import { use, useEffect, useState } from 'react';
import styles from '@/app/admin/admin.module.css';
import { AdminLabBundle } from '@/lib/admin/types';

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

      {status ? <p className={styles.statusNote}>{status}</p> : null}

      <div className={styles.previewSectionList}>
        {worksheet?.sections.map((section) => (
          <section key={section.id} className={styles.previewCard}>
            <h2 className={styles.sectionTitle}>{section.title}</h2>
            <p className={styles.subtitle} style={{ marginTop: 0 }}>
              {section.description || 'No section description provided.'}
            </p>
            <div className={styles.previewSectionList}>
              {section.fields.map((field) => (
                <div key={field.id} className={styles.previewField}>
                  <strong>{field.label}</strong>
                  <div className={styles.historyMeta}>
                    <span>{field.type}</span>
                    <span>{field.id}</span>
                    {field.required ? <span>required</span> : null}
                  </div>
                  {field.placeholder || field.helperText ? (
                    <div className={styles.previewValue}>{field.placeholder || field.helperText}</div>
                  ) : null}
                  {field.type === 'table' ? (
                    <div className={styles.previewValue}>
                      Columns: {field.tableConfig?.columns.join(', ') || 'None'}
                      <br />
                      Rows: {field.tableConfig?.rows.join(', ') || 'None'}
                    </div>
                  ) : null}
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
