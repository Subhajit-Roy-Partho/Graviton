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

  const publishedCount = labs.filter((lab) => lab.publishedWorksheetVersionId).length;
  const draftOnlyCount = labs.filter((lab) => lab.draftWorksheetVersionId && !lab.publishedWorksheetVersionId).length;

  const loadLabs = async () => {
    const response = await fetch('/api/admin/labs');
    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || 'Unable to load authoring labs.');
    }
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
      <section className={styles.dashboardHero}>
        <div className={styles.dashboardHeroContent}>
          <span className={styles.eyebrow}>Admin Console</span>
          <div className={styles.dashboardTitleRow}>
            <h1 className={styles.title}>Graviton authoring workspace</h1>
            <span className={styles.metaChip}>{labs.length} live lab{labs.length === 1 ? '' : 's'}</span>
          </div>
          <p className={styles.subtitle}>
            Shape the worksheet students see, keep rubric logic aligned, and publish from a calmer authoring surface.
          </p>
          <div className={styles.metrics}>
            <div className={styles.metric}>
              <span className={styles.metricLabel}>Published labs</span>
              <span className={styles.metricValue}>{publishedCount}</span>
            </div>
            <div className={styles.metric}>
              <span className={styles.metricLabel}>Draft-ready labs</span>
              <span className={styles.metricValue}>{labs.length}</span>
            </div>
            <div className={styles.metric}>
              <span className={styles.metricLabel}>Unpublished shells</span>
              <span className={styles.metricValue}>{draftOnlyCount}</span>
            </div>
          </div>
        </div>
        <div className={styles.actions}>
          <Link href="/professor" className={styles.ghostButton}>
            Review queue
          </Link>
        </div>
      </section>

      <div className={styles.dashboardLayout}>
        <aside className={styles.dashboardCreatePanel}>
          <div className={styles.dashboardPanelHeader}>
            <h2 className={styles.sidebarTitle}>Create a new authoring lab</h2>
            <p className={styles.dashboardPanelNote}>Start with a shell, then author the worksheet in the editor.</p>
          </div>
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
            {status ? (
              <div className={`${styles.statusBanner} ${status.includes('Unable') ? styles.statusBannerError : styles.statusBannerSuccess}`}>
                {status}
              </div>
            ) : null}
          </form>
        </aside>

        <section className={styles.dashboardCanvas}>
          <div className={styles.dashboardCanvasHeader}>
            <div>
              <h2 className={styles.panelTitle}>Live authoring labs</h2>
              <p className={styles.dashboardPanelNote}>Open the worksheet editor, preview the student view, or inspect recent activity.</p>
            </div>
            <button
              className={styles.secondaryButton}
              onClick={() =>
                loadLabs().catch((error) => {
                  setStatus(error instanceof Error ? error.message : 'Unable to load authoring labs.');
                })
              }
            >
              Refresh
            </button>
          </div>

          <div className={styles.labList}>
            {labs.map((lab) => (
              <article key={lab.labId} className={styles.dashboardLabCard}>
                <div className={styles.dashboardLabHeader}>
                  <div>
                    <h3>{lab.title}</h3>
                    <div className={styles.labMeta}>
                      <span>
                        Lab: <span className={styles.code}>{lab.labId}</span>
                      </span>
                      <span>Last edited by {lab.lastEditedBy || 'Unknown'}</span>
                      <span>{lab.publishedAt ? `Published ${new Date(lab.publishedAt).toLocaleDateString()}` : 'Not yet published'}</span>
                    </div>
                  </div>
                  <div className={styles.cardChipColumn}>
                    <span className={styles.metaChip}>Authoring</span>
                    {lab.publishedBy ? <span className={styles.metaChip}>By {lab.publishedBy}</span> : null}
                  </div>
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
