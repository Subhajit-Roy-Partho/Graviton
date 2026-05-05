'use client';

import Link from 'next/link';
import { use, useEffect, useState } from 'react';
import styles from '@/app/admin/admin.module.css';
import { HistoryBundle } from '@/lib/admin/types';

interface PageProps {
  params: Promise<{ labId: string }>;
}

export default function AdminLabHistoryPage({ params }: PageProps) {
  const { labId } = use(params);
  const [history, setHistory] = useState<HistoryBundle | null>(null);
  const [status, setStatus] = useState('');

  useEffect(() => {
    fetch(`/api/admin/labs/${labId}/history`)
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.error || 'Unable to load history.');
        }
        setHistory(data);
      })
      .catch((error) => {
        setStatus(error instanceof Error ? error.message : 'Unable to load history.');
      });
  }, [labId]);

  return (
    <div className={styles.shell}>
      <Link className={styles.backLink} href={`/admin/labs/${labId}`}>
        Back to editor
      </Link>
      <section className={styles.hero}>
        <div>
          <span className={styles.eyebrow}>Activity History</span>
          <h1 className={styles.title}>Who changed what</h1>
          <p className={styles.subtitle}>
            Review every draft save, publish, rollback, syllabus upload, and asset upload recorded for this lab.
          </p>
        </div>
      </section>

      {status ? <div className={`${styles.statusBanner} ${styles.statusBannerError}`}>{status}</div> : null}

      <div className={styles.historyList}>
        {history?.changes.map((change) => (
          <article key={change.id} className={styles.historyCard}>
            <div className={styles.historyCardHeader}>
              <div>
                <h2 className={styles.historyTitle}>{change.summary}</h2>
                <div className={styles.historyMeta}>
                  <span className={styles.metaChip}>{change.actionType}</span>
                  <span>{change.actorName || 'Unknown actor'}</span>
                  <span>{change.actorRole || 'unknown role'}</span>
                  <span>{new Date(change.createdAt).toLocaleString()}</span>
                </div>
              </div>
              <span className={styles.historyCountBadge}>{change.entries.length} diff{change.entries.length === 1 ? '' : 's'}</span>
            </div>
            {change.entries.length > 0 ? (
              <table className={styles.diffTable}>
                <thead>
                  <tr>
                    <th>Path</th>
                    <th>Before</th>
                    <th>After</th>
                  </tr>
                </thead>
                <tbody>
                  {change.entries.slice(0, 20).map((entry) => (
                    <tr key={entry.id}>
                      <td className={styles.code}>{entry.path}</td>
                      <td><pre className={styles.diffValue}>{JSON.stringify(entry.beforeJson, null, 2)}</pre></td>
                      <td><pre className={styles.diffValue}>{JSON.stringify(entry.afterJson, null, 2)}</pre></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className={styles.emptyState}>No field-level differences were stored for this action.</div>
            )}
            {change.entries.length > 20 ? (
              <p className={styles.statusNote}>Showing the first 20 diff entries for readability.</p>
            ) : null}
          </article>
        ))}

        {history?.audit.map((event) => (
          <article key={event.id} className={styles.historyCard}>
            <div className={styles.historyCardHeader}>
              <div>
                <h2 className={styles.historyTitle}>{event.eventType}</h2>
                <div className={styles.historyMeta}>
                  <span>{event.actorName || 'Unknown actor'}</span>
                  <span>{event.actorRole || 'unknown role'}</span>
                  <span>{new Date(event.createdAt).toLocaleString()}</span>
                </div>
              </div>
              <span className={styles.metaChip}>Audit</span>
            </div>
            <pre className={styles.diffValue}>{JSON.stringify(event.details, null, 2)}</pre>
          </article>
        ))}

        {history && history.changes.length === 0 && history.audit.length === 0 ? (
          <div className={styles.emptyState}>No history has been recorded yet.</div>
        ) : null}
      </div>
    </div>
  );
}
