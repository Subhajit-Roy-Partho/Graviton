import { Submission } from './types';
import { Store } from './store';

export interface SubmissionResult {
  synced: boolean;
  error?: string;
  savedAt: Date;
}

export const SubmissionService = {
  /**
   * Saves a submission with a guarantee of local persistence.
   * Attempts to sync to the server immediately.
   */
  async saveSubmission(submission: Submission): Promise<SubmissionResult> {
    const timestamp = new Date();

    // 1. CRITICAL: Save locally first (Backup)
    // We use the synchronous/local Store to ensure data is on disk (localStorage)
    // before attempting any network operations.
    try {
      await Store.saveSubmission(submission);
      console.log(`[SubmissionService] Local backup saved for ${submission.studentId}`);
    } catch (e) {
      console.error("[SubmissionService] Critical Error: Failed to save locally", e);
      // If we can't save locally, we shouldn't proceed silently.
      throw new Error("Failed to save specific backup to browser storage. Please check your device storage.");
    }

    // 2. Attempt to Sync with OCI Database via API
    try {
      // NOTE: This endpoint should map to a route that executes the INSERT logic
      // defined in our schema.sql (using the permissions we set up).
      
      // FIX: Use correct dynamic route
      const apiUrl = `/api/grade/submission/${submission.labId}/${submission.studentId}`;
      
      // Guest Check: If Guest, skip server sync entirely
      if (submission.section === 'Guest') {
        console.log('[SubmissionService] Guest user (or no section). Skipping server sync.');
        return { 
          synced: false, 
          savedAt: timestamp,
          error: 'Guest Mode: Saved locally only'
        };
      }

      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(submission),
      });

      if (!response.ok) {
        throw new Error(`Server sync failed with status: ${response.status}`);
      }

      // If successful, we could optionally update the local store to mark it as 'clean'
      // or 'synced', but for now, just returning success is enough.
      return { 
        synced: true, 
        savedAt: timestamp 
      };

    } catch (error: any) {
      console.warn("[SubmissionService] Network sync failed. Data is safe locally.", error);
      
      // Return false for synced so the UI can show a "Retry" button or "Saved Offline" status.
      return { 
        synced: false, 
        error: error.message || 'Network Error',
        savedAt: timestamp
      };
    }
  }
};
