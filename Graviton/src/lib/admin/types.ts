import { Lab } from '@/lib/types';

export type AdminActionType =
  | 'draft_save'
  | 'publish'
  | 'rollback'
  | 'delete'
  | 'restore'
  | 'syllabus_upload'
  | 'asset_upload'
  | 'yaml_import'
  | 'yaml_export';

export type RubricConditionType =
  | 'all_parts_present'
  | 'n_of_m_parts_present'
  | 'keyword_or_concept_match'
  | 'numeric_range'
  | 'table_completion'
  | 'manual_override_guidance'
  | 'image_match'
  | 'text_explanation_match';

export interface AdminActor {
  id: string;
  name: string;
  role: 'ta' | 'professor';
  username?: string;
}

export interface RubricCriterion {
  id: string;
  label: string;
  conditionType: RubricConditionType;
  points: number;
  feedbackText: string;
  requiredCount?: number | null;
  totalCount?: number | null;
  keywords?: string[];
  minValue?: number | null;
  maxValue?: number | null;
  toleranceNotes?: string;
}

export interface ImageExpectation {
  id: string;
  label: string;
  textDescription: string;
  referenceAssetIds: string[];
  acceptableVariants?: string;
  requiredElements?: string;
  strictness: 'low' | 'medium' | 'high';
  toleranceNotes?: string;
}

export interface RubricSectionDefinition {
  id: string;
  title: string;
  pointsPossible: number;
  keys: string[];
  criteria: RubricCriterion[];
  generatedDescription: string;
  imageExpectations: ImageExpectation[];
}

export interface RubricDefinition {
  courseTitle: string;
  courseId: string | null;
  assignmentId: string | null;
  totalPoints: number;
  sections: RubricSectionDefinition[];
}

export interface VersionRecord {
  id: string;
  versionNumber: number;
  status: 'draft' | 'published' | 'archived';
  createdBy: string | null;
  updatedBy: string | null;
  publishedBy: string | null;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
}

export interface WorksheetVersionRecord extends VersionRecord {
  title: string;
  structure: Lab;
}

export interface RubricVersionRecord extends VersionRecord {
  worksheetVersionId: string | null;
  totalPoints: number;
  rubric: RubricDefinition;
}

export interface SyllabusDocumentVersion {
  id: string;
  versionNumber: number;
  fileName: string;
  mimeType: string;
  status: 'draft' | 'active' | 'archived';
  canvasFileId: string | null;
  canvasFolderId: string | null;
  storageUrl: string | null;
  createdBy: string | null;
  activatedBy: string | null;
  createdAt: string;
  activatedAt: string | null;
}

export interface AdminAssetRecord {
  id: string;
  entityType: 'rubric' | 'worksheet' | 'question' | 'syllabus';
  entityId: string | null;
  fileName: string;
  mimeType: string;
  canvasFileId: string | null;
  canvasFolderId: string | null;
  storageUrl: string | null;
  metadata: Record<string, unknown>;
  createdBy: string | null;
  createdAt: string;
}

export interface AdminLabSummary {
  courseConfigId: string;
  labId: string;
  slug: string;
  title: string;
  rubricDir: string | null;
  lastEditedBy: string | null;
  publishedBy: string | null;
  updatedAt: string;
  publishedAt: string | null;
  draftWorksheetVersionId: string | null;
  publishedWorksheetVersionId: string | null;
  activeSyllabusVersionId: string | null;
}

export interface AdminLabBundle {
  summary: AdminLabSummary;
  draftWorksheet: WorksheetVersionRecord | null;
  publishedWorksheet: WorksheetVersionRecord | null;
  draftRubric: RubricVersionRecord | null;
  publishedRubric: RubricVersionRecord | null;
  syllabusDocuments: SyllabusDocumentVersion[];
  assets: AdminAssetRecord[];
}

export interface ChangeEntryRecord {
  id: string;
  path: string;
  beforeJson: unknown;
  afterJson: unknown;
}

export interface ChangeSetRecord {
  id: string;
  actionType: AdminActionType;
  entityType: string;
  entityId: string | null;
  summary: string;
  actorId: string | null;
  actorName: string | null;
  actorRole: string | null;
  createdAt: string;
  entries: ChangeEntryRecord[];
}

export interface AuditLogRecord {
  id: string;
  eventType: string;
  actorId: string | null;
  actorName: string | null;
  actorRole: string | null;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface HistoryBundle {
  changes: ChangeSetRecord[];
  audit: AuditLogRecord[];
}

export interface SaveDraftPayload {
  worksheet: Lab;
  rubric: RubricDefinition;
}
