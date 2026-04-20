'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import styles from './admin.module.css';
import { AdminLabSummary } from '@/lib/admin/types';

export default function AdminDashboardPage() {
  const [labs, setLabs] = useState<AdminLabSummary[]>([]);
  const [labId, setLabId] = useState('');
  const [title, setTitle] = useState('');
  const [status, setStatus] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const loadLabs = async () => {
    const response = await fetch('/api/admin/labs');
    const data = await response.json();
    setLabs(data.labs || []);
  };

  useEffect(() => {
    loadLabs().catch((error) => {
      console.error('Failed to load admin labs', error);
      setStatus('Unable to load authoring labs.');
    });
  }, []);

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    setIsSaving(true);
    setStatus('');

    try {
      const response = await fetch('/api/admin/labs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ labId, title }),
      });

      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.error || 'Unable to create the lab.');
      }

      setLabId('');
      setTitle('');
      setStatus('Lab shell created.');
      await loadLabs();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Unable to create the lab.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className={styles.shell}>
      <section className={styles.hero}>
        <div>
          <span className={styles.eyebrow}>Admin Console</span>
          <h1 className={styles.title}>Graviton authoring workspace</h1>
          <p className={styles.subtitle}>
            Manage published worksheets, rubric drafts, syllabus versions, and the edit trace for every
            professor or TA change from one place.
          </p>
        </div>
        <div className={styles.actions}>
          <Link href="/professor" className={styles.ghostButton}>
            Review queue
          </Link>
        </div>
      </section>

      <div className={styles.metrics}>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Labs managed</span>
          <span className={styles.metricValue}>{labs.length}</span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Recently updated</span>
          <span className={styles.metricValue}>{labs[0]?.title || 'No labs yet'}</span>
        </div>
      </div>

      <div className={styles.dashboardGrid}>
        <aside className={styles.sidebar}>
          <h2 className={styles.sidebarTitle}>Create a new authoring lab</h2>
          <form className={styles.stack} onSubmit={handleCreate}>
            <div>
              <label className={styles.label} htmlFor="lab-id">
                Lab ID
              </label>
              <input
                id="lab-id"
                className={styles.input}
                placeholder="lab-11"
                value={labId}
                onChange={(event) => setLabId(event.target.value)}
              />
            </div>
            <div>
              <label className={styles.label} htmlFor="lab-title">
                Lab title
              </label>
              <input
                id="lab-title"
                className={styles.input}
                placeholder="Lab 11: Example Topic"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
              />
            </div>
            <button className={styles.primaryButton} disabled={isSaving} type="submit">
              {isSaving ? 'Creating...' : 'Create lab shell'}
            </button>
            {status ? <p className={styles.statusNote}>{status}</p> : null}
          </form>
        </aside>

        <section className={styles.panel}>
          <div className={styles.row} style={{ marginBottom: '1rem' }}>
            <h2 className={styles.panelTitle}>Live authoring labs</h2>
            <button className={styles.secondaryButton} onClick={() => loadLabs()}>
              Refresh
            </button>
          </div>

          <div className={styles.labList}>
            {labs.map((lab) => (
              <article key={lab.labId} className={styles.labCard}>
                <h3>{lab.title}</h3>
                <div className={styles.labMeta}>
                  <span>
                    <strong>Lab:</strong> <span className={styles.code}>{lab.labId}</span>
                  </span>
                  <span>
                    <strong>Last edited by:</strong> {lab.lastEditedBy || 'Unknown'}
                  </span>
                  <span>
                    <strong>Published by:</strong> {lab.publishedBy || 'Not yet published'}
                  </span>
                </div>
                <div className={styles.labCardActions}>
                  <Link className={styles.primaryButton} href={`/admin/labs/${lab.labId}`}>
                    Open editor
                  </Link>
                  <Link className={styles.secondaryButton} href={`/admin/labs/${lab.labId}/preview`}>
                    Preview
                  </Link>
                  <Link className={styles.ghostButton} href={`/admin/labs/${lab.labId}/history`}>
                    Activity history
                  </Link>
                </div>
              </article>
            ))}

            {labs.length === 0 ? <div className={styles.emptyState}>No authoring labs are available yet.</div> : null}
          </div>
        </section>
      </div>
    </div>
  );
}
