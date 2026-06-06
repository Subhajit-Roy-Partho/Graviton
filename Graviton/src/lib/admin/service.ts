import fs from 'fs/promises';
import path from 'path';
import YAML from 'yaml';
import { db, ensureCoreSchema, generateUUID } from '@/lib/db';
import { Store } from '@/lib/store';
import { Lab } from '@/lib/types';
import { uploadCourseFile } from '@/lib/canvasApi';
import {
  AdminActionType,
  AdminActor,
  AdminAssetRecord,
  AdminLabBundle,
  AdminLabSummary,
  AuditLogRecord,
  ChangeEntryRecord,
  ChangeSetRecord,
  HistoryBundle,
  RubricConditionType,
  RubricCriterion,
  RubricDefinition,
  RubricSectionDefinition,
  RubricVersionRecord,
  SaveDraftPayload,
  SyllabusDocumentVersion,
  WorksheetVersionRecord,
} from './types';

type DbRow = Record<string, unknown>;

interface CourseConfigRow extends DbRow {
  id: string;
  labId: string;
  slug: string;
  title: string;
  rubricDir: string | null;
  activeSyllabusVersionId: string | null;
  currentPublishedWorksheetVersionId: string | null;
  currentDraftWorksheetVersionId: string | null;
  currentPublishedRubricVersionId: string | null;
  currentDraftRubricVersionId: string | null;
  createdBy: string | null;
  updatedBy: string | null;
  publishedBy: string | null;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
}

interface MutableLabPayload {
  title: string;
  worksheet: Lab;
  rubric: RubricDefinition;
}

const SYSTEM_ACTOR: AdminActor = {
  id: 'system',
  name: 'System Bootstrap',
  role: 'professor',
};

const SEEDED_LAB_IDS = ['lab-11'] as const;
const REMOVED_SEEDED_LAB_IDS = ['lab-01', 'lab-02', 'lab-05', 'lab-06', 'lab-07', 'lab-08', 'lab-09', 'lab-10'] as const;

const RUBRIC_DIR_BY_LAB: Record<string, string> = {
  'lab-01': 'MeasurementsOfATable',
  'lab-02': 'LinearMotion',
  'lab-05': 'ConservationMomentum',
  'lab-06': 'Pendulum',
  'lab-07': 'HookesLaw',
  'lab-08': 'ArchiMedesPrinciple',
  'lab-09': 'Waves',
  'lab-10': 'SpeedOfSound',
  'lab-11': 'QuickGraderSmokeTest',
};

const EDITABLE_CONDITION_TYPES: RubricConditionType[] = [
  'all_parts_present',
  'n_of_m_parts_present',
  'keyword_or_concept_match',
  'numeric_range',
  'table_completion',
  'manual_override_guidance',
  'image_match',
  'text_explanation_match',
];

const RUBRIC_PLACEHOLDER_MARKERS = [
  'placeholder',
  'todo',
  'replace this section',
  'fill in after',
  'steps to complete this config',
] as const;

let ensureReadyPromise: Promise<void> | null = null;

function getRubricsRoot(): string {
  return path.join(process.cwd(), '..', 'rubrics');
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function safeParseJson<T>(value: unknown, fallback: T): T {
  if (typeof value !== 'string' || value.trim() === '') {
    return fallback;
  }
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

function toNumber(value: unknown, fallback = 0): number {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function unique<T>(values: T[]): T[] {
  return Array.from(new Set(values));
}

function diffValues(before: unknown, after: unknown, currentPath = ''): Array<{ path: string; before: unknown; after: unknown }> {
  if (JSON.stringify(before) === JSON.stringify(after)) {
    return [];
  }

  if (
    before &&
    after &&
    typeof before === 'object' &&
    typeof after === 'object' &&
    !Array.isArray(before) &&
    !Array.isArray(after)
  ) {
    const keys = unique([...Object.keys(before as Record<string, unknown>), ...Object.keys(after as Record<string, unknown>)]);
    const diffs = keys.flatMap((key) =>
      diffValues(
        (before as Record<string, unknown>)[key],
        (after as Record<string, unknown>)[key],
        currentPath ? `${currentPath}.${key}` : key,
      ),
    );
    return diffs.length ? diffs : [{ path: currentPath || 'root', before, after }];
  }

  return [{ path: currentPath || 'root', before, after }];
}

function getCourseTitleFromLab(lab: Lab): string {
  return lab.title;
}

function getRubricDirForLab(lab: Lab): string {
  return RUBRIC_DIR_BY_LAB[lab.id] || lab.title.replace(/^Lab\s+\d+:\s*/i, '').replace(/[^A-Za-z0-9]/g, '');
}

function getRubricYamlPath(lab: Lab): string {
  return path.join(getRubricsRoot(), getRubricDirForLab(lab), 'main.yaml');
}

function getSeedLabs(): Lab[] {
  const labsById = new Map(Store.getLabs().map((lab) => [lab.id, lab]));

  return SEEDED_LAB_IDS.map((labId) => {
    const lab = labsById.get(labId);
    if (!lab) {
      throw new Error(`Seed lab ${labId} is missing from Store.getLabs().`);
    }
    return lab;
  });
}

function hasPlaceholderMarker(value: string): boolean {
  const normalized = value.trim().toLowerCase();
  return RUBRIC_PLACEHOLDER_MARKERS.some((marker) => normalized.includes(marker));
}

function isMeaningfulRubricSection(sectionId: string, section: Record<string, any>): boolean {
  const title = String(section.title || sectionId).trim();
  const description = String(section.description || '').trim();
  const keys = Array.isArray(section.keys) ? section.keys.map(String).filter(Boolean) : [];
  const pointsPossible = Number(section.points || 0);

  if (pointsPossible <= 0 || description.length === 0) {
    return false;
  }

  if (
    hasPlaceholderMarker(sectionId) ||
    hasPlaceholderMarker(title) ||
    hasPlaceholderMarker(description)
  ) {
    return false;
  }

  return keys.length > 0 || description.length > 0;
}

function createDefaultCriterion(section: RubricSectionDefinition, index: number): RubricCriterion {
  return {
    id: `${section.id}-criterion-${index + 1}`,
    label: index === 0 ? 'Completion and correctness' : `Criterion ${index + 1}`,
    conditionType: index === 0 ? 'manual_override_guidance' : EDITABLE_CONDITION_TYPES[index % EDITABLE_CONDITION_TYPES.length],
    points: Math.max(1, Math.round((section.pointsPossible / Math.max(1, index + 1)) * 100) / 100),
    feedbackText: 'Award partial credit when the student answer is present but incomplete.',
  };
}

function createStructuredRubricFromLab(lab: Lab): RubricDefinition {
  const sections: RubricSectionDefinition[] = lab.sections.map((section, sectionIndex) => {
    const answerFields = section.fields.filter((field) => field.type !== 'content');
    const pointsPossible = Math.max(1, answerFields.length);
    const baseSection: RubricSectionDefinition = {
      id: section.id,
      title: section.title,
      pointsPossible,
      keys: answerFields.map((field) => field.id),
      criteria: [],
      generatedDescription: '',
      imageExpectations: [],
    };

    const criteriaCount = Math.max(1, Math.min(3, answerFields.length || 1));
    const basePoints = Math.max(1, Math.floor(pointsPossible / criteriaCount));
    baseSection.criteria = Array.from({ length: criteriaCount }, (_, index) => ({
      ...createDefaultCriterion(baseSection, index),
      points: index === criteriaCount - 1 ? Math.max(0, pointsPossible - basePoints * (criteriaCount - 1)) : basePoints,
    }));
    baseSection.generatedDescription = generateSectionDescription(baseSection);

    if (answerFields.some((field) => field.type === 'whiteboard')) {
      baseSection.imageExpectations.push({
        id: `${section.id}-image-1`,
        label: `${section.title} diagram expectation`,
        textDescription: 'Describe the expected diagram elements, labels, and relationships instructors should look for.',
        referenceAssetIds: [],
        acceptableVariants: 'Allow equivalent layouts, mirrored diagrams, and visually different but physically correct sketches.',
        requiredElements: 'List the visual elements that must appear for full credit.',
        strictness: 'medium',
        toleranceNotes: 'Do not require exact pixel matching. Grade by expected elements and explanation.',
      });
      baseSection.generatedDescription = generateSectionDescription(baseSection);
    }

    return baseSection;
  });

  return {
    courseTitle: getCourseTitleFromLab(lab),
    courseId: null,
    assignmentId: null,
    totalPoints: sections.reduce((sum, section) => sum + section.pointsPossible, 0),
    sections,
  };
}

function normalizeCriterionPoints(sectionPoints: number, criteria: RubricCriterion[]): RubricCriterion[] {
  if (criteria.length === 0) {
    return [];
  }
  const normalized = criteria.map((criterion, index) => ({
    ...criterion,
    points:
      index === criteria.length - 1
        ? Math.max(0, sectionPoints - criteria.slice(0, index).reduce((sum, item) => sum + Math.max(0, item.points), 0))
        : Math.max(0, criterion.points),
  }));

  return normalized;
}

function generateSectionDescription(section: RubricSectionDefinition): string {
  const lines: string[] = [];

  for (const criterion of normalizeCriterionPoints(section.pointsPossible, section.criteria)) {
    lines.push(`- ${criterion.points} pt${criterion.points === 1 ? '' : 's'} for ${criterion.label}. ${criterion.feedbackText}`.trim());
  }

  for (const expectation of section.imageExpectations) {
    lines.push(`- Image evaluation: ${expectation.textDescription}`);
    if (expectation.requiredElements) {
      lines.push(`- Required visual elements: ${expectation.requiredElements}`);
    }
    if (expectation.toleranceNotes) {
      lines.push(`- Tolerance: ${expectation.toleranceNotes}`);
    }
  }

  return lines.join('\n');
}

function normalizeRubricDefinition(rubric: RubricDefinition): RubricDefinition {
  const sections = rubric.sections.map((section) => {
    const normalizedCriteria = normalizeCriterionPoints(
      Math.max(0, section.pointsPossible),
      section.criteria.map((criterion) => ({
        ...criterion,
        conditionType: EDITABLE_CONDITION_TYPES.includes(criterion.conditionType)
          ? criterion.conditionType
          : 'manual_override_guidance',
        keywords: criterion.keywords || [],
      })),
    );
    const normalizedSection: RubricSectionDefinition = {
      ...section,
      pointsPossible: Math.max(0, section.pointsPossible),
      keys: section.keys || [],
      criteria: normalizedCriteria,
      imageExpectations: (section.imageExpectations || []).map((expectation) => ({
        ...expectation,
        referenceAssetIds: expectation.referenceAssetIds || [],
        strictness: expectation.strictness || 'medium',
      })),
      generatedDescription: section.generatedDescription || '',
    };
    normalizedSection.generatedDescription = generateSectionDescription(normalizedSection);
    return normalizedSection;
  });

  return {
    ...rubric,
    sections,
    totalPoints: sections.reduce((sum, section) => sum + section.pointsPossible, 0),
  };
}

function parseCriteriaFromDescription(sectionId: string, description: string, defaultPoints: number): RubricCriterion[] {
  const bulletLines = description
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('-'));

  if (bulletLines.length === 0) {
    return [
      {
        id: `${sectionId}-criterion-1`,
        label: 'Instructor guidance',
        conditionType: 'manual_override_guidance',
        points: defaultPoints,
        feedbackText: description.trim() || 'Award credit based on the rubric guidance for this section.',
      },
    ];
  }

  const distributedPoints = Math.max(1, Math.floor(defaultPoints / bulletLines.length));

  return bulletLines.map((line, index) => {
    const pointMatch = line.match(/(\d+(?:\.\d+)?)\s*pt/i);
    const points = pointMatch ? Number(pointMatch[1]) : distributedPoints;
    const cleaned = line.replace(/^-+\s*/, '').trim();
    return {
      id: `${sectionId}-criterion-${index + 1}`,
      label: cleaned.length > 80 ? `${cleaned.slice(0, 77)}...` : cleaned,
      conditionType: cleaned.toLowerCase().includes('diagram')
        ? 'image_match'
        : cleaned.toLowerCase().includes('partial')
          ? 'text_explanation_match'
          : 'manual_override_guidance',
      points,
      feedbackText: cleaned,
    };
  });
}

async function readRubricYamlForLab(lab: Lab): Promise<RubricDefinition | null> {
  const rubricPath = getRubricYamlPath(lab);

  try {
    const raw = await fs.readFile(rubricPath, 'utf8');
    const parsed = YAML.parse(raw) as Record<string, any>;
    const rubricEntries = Object.entries(parsed?.grading?.rubric || {});
    const hasMeaningfulSection = rubricEntries.some(([sectionId, value]) =>
      isMeaningfulRubricSection(String(sectionId), value as Record<string, any>),
    );

    if (!hasMeaningfulSection) {
      return null;
    }

    const rubricSections = rubricEntries.map(([sectionId, value]) => {
      const section = value as Record<string, any>;
      const keys = Array.isArray(section.keys) ? section.keys.map(String) : [];
      const pointsPossible = Number(section.points || 0);
      const criteria = parseCriteriaFromDescription(String(sectionId), String(section.description || ''), pointsPossible);
      const normalizedSection: RubricSectionDefinition = {
        id: String(sectionId),
        title: String(section.title || sectionId),
        pointsPossible,
        keys,
        criteria,
        generatedDescription: String(section.description || ''),
        imageExpectations: [],
      };
      normalizedSection.generatedDescription = generateSectionDescription(normalizedSection);
      return normalizedSection;
    });

    return normalizeRubricDefinition({
      courseTitle: String(parsed?.course || lab.title),
      courseId: parsed?.course_id != null ? String(parsed.course_id) : null,
      assignmentId: parsed?.assignment_id != null ? String(parsed.assignment_id) : null,
      totalPoints: Number(parsed?.grading?.total_points || rubricSections.reduce((sum, section) => sum + section.pointsPossible, 0)),
      sections: rubricSections,
    });
  } catch {
    return null;
  }
}

async function loadSeedRubricOrThrow(lab: Lab): Promise<RubricDefinition> {
  const rubric = await readRubricYamlForLab(lab);
  if (rubric) {
    return rubric;
  }

  throw new Error(
    `Seed lab ${lab.id} requires a non-placeholder rubric YAML at ${getRubricYamlPath(lab)}.`,
  );
}

function toYamlDocument(summary: AdminLabSummary, rubric: RubricDefinition): string {
  const gradingRubric = rubric.sections.reduce<Record<string, unknown>>((acc, section) => {
    acc[section.id] = {
      title: section.title,
      points: section.pointsPossible,
      keys: section.keys,
      description: generateSectionDescription(section),
    };
    return acc;
  }, {});

  const doc = {
    course: rubric.courseTitle || summary.title,
    course_id: rubric.courseId ?? null,
    assignment_id: rubric.assignmentId ?? null,
    grading: {
      total_points: rubric.totalPoints,
      rubric: gradingRubric,
    },
  };

  return YAML.stringify(doc);
}

function getSummaryFromCourseRow(row: CourseConfigRow, userNames: Record<string, string>): AdminLabSummary {
  return {
    courseConfigId: String(row.id),
    labId: String(row.labId),
    slug: String(row.slug),
    title: String(row.title),
    rubricDir: row.rubricDir ? String(row.rubricDir) : null,
    lastEditedBy: row.updatedBy ? userNames[String(row.updatedBy)] || String(row.updatedBy) : null,
    publishedBy: row.publishedBy ? userNames[String(row.publishedBy)] || String(row.publishedBy) : null,
    updatedAt: String(row.updatedAt),
    publishedAt: row.publishedAt ? String(row.publishedAt) : null,
    draftWorksheetVersionId: row.currentDraftWorksheetVersionId ? String(row.currentDraftWorksheetVersionId) : null,
    publishedWorksheetVersionId: row.currentPublishedWorksheetVersionId ? String(row.currentPublishedWorksheetVersionId) : null,
    activeSyllabusVersionId: row.activeSyllabusVersionId ? String(row.activeSyllabusVersionId) : null,
  };
}

async function lookupUserNames(ids: Array<string | null | undefined>): Promise<Record<string, string>> {
  const filteredIds = unique(ids.filter((value): value is string => Boolean(value)));
  if (filteredIds.length === 0) {
    return {};
  }

  const placeholders = filteredIds.map(() => '?').join(', ');
  const result = await db.execute({
    sql: `SELECT id, name FROM users WHERE id IN (${placeholders})`,
    args: filteredIds,
  });

  return Object.fromEntries(
    (result.rows as DbRow[]).map((row) => [String(row.id), String(row.name)]),
  );
}

async function executeSchemaStatement(sql: string) {
  await db.execute(sql);
}

async function ensureSchema(): Promise<void> {
  await ensureCoreSchema();

  const statements = [
    `CREATE TABLE IF NOT EXISTS course_configs (
      id TEXT PRIMARY KEY,
      lab_id TEXT NOT NULL UNIQUE,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      rubric_dir TEXT,
      active_syllabus_version_id TEXT,
      current_published_worksheet_version_id TEXT,
      current_draft_worksheet_version_id TEXT,
      current_published_rubric_version_id TEXT,
      current_draft_rubric_version_id TEXT,
      created_by TEXT,
      updated_by TEXT,
      published_by TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      published_at DATETIME
    )`,
    `CREATE TABLE IF NOT EXISTS worksheet_versions (
      id TEXT PRIMARY KEY,
      course_config_id TEXT NOT NULL,
      version_number INTEGER NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('draft', 'published', 'archived')),
      title TEXT NOT NULL,
      structure_json TEXT NOT NULL CHECK (json_valid(structure_json)),
      created_by TEXT,
      updated_by TEXT,
      published_by TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      published_at DATETIME,
      FOREIGN KEY (course_config_id) REFERENCES course_configs(id)
    )`,
    `CREATE TABLE IF NOT EXISTS rubric_versions (
      id TEXT PRIMARY KEY,
      course_config_id TEXT NOT NULL,
      worksheet_version_id TEXT,
      version_number INTEGER NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('draft', 'published', 'archived')),
      total_points REAL DEFAULT 0,
      rubric_json TEXT NOT NULL CHECK (json_valid(rubric_json)),
      llm_description TEXT,
      created_by TEXT,
      updated_by TEXT,
      published_by TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      published_at DATETIME,
      FOREIGN KEY (course_config_id) REFERENCES course_configs(id),
      FOREIGN KEY (worksheet_version_id) REFERENCES worksheet_versions(id)
    )`,
    `CREATE TABLE IF NOT EXISTS syllabus_documents (
      id TEXT PRIMARY KEY,
      course_config_id TEXT NOT NULL,
      version_number INTEGER NOT NULL,
      file_name TEXT NOT NULL,
      mime_type TEXT,
      status TEXT NOT NULL CHECK (status IN ('draft', 'active', 'archived')),
      canvas_file_id TEXT,
      canvas_folder_id TEXT,
      storage_url TEXT,
      created_by TEXT,
      activated_by TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      activated_at DATETIME,
      FOREIGN KEY (course_config_id) REFERENCES course_configs(id)
    )`,
    `CREATE TABLE IF NOT EXISTS admin_assets (
      id TEXT PRIMARY KEY,
      course_config_id TEXT NOT NULL,
      rubric_version_id TEXT,
      entity_type TEXT NOT NULL,
      entity_id TEXT,
      file_name TEXT NOT NULL,
      mime_type TEXT,
      canvas_file_id TEXT,
      canvas_folder_id TEXT,
      storage_url TEXT,
      metadata_json TEXT CHECK (json_valid(metadata_json)),
      created_by TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (course_config_id) REFERENCES course_configs(id),
      FOREIGN KEY (rubric_version_id) REFERENCES rubric_versions(id)
    )`,
    `CREATE TABLE IF NOT EXISTS admin_change_sets (
      id TEXT PRIMARY KEY,
      course_config_id TEXT NOT NULL,
      actor_id TEXT,
      actor_name TEXT,
      actor_role TEXT,
      action_type TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT,
      summary TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (course_config_id) REFERENCES course_configs(id)
    )`,
    `CREATE TABLE IF NOT EXISTS admin_change_entries (
      id TEXT PRIMARY KEY,
      change_set_id TEXT NOT NULL,
      path TEXT NOT NULL,
      before_json TEXT,
      after_json TEXT,
      FOREIGN KEY (change_set_id) REFERENCES admin_change_sets(id) ON DELETE CASCADE
    )`,
    `CREATE TABLE IF NOT EXISTS admin_audit_log (
      id TEXT PRIMARY KEY,
      course_config_id TEXT,
      actor_id TEXT,
      actor_name TEXT,
      actor_role TEXT,
      event_type TEXT NOT NULL,
      details_json TEXT CHECK (json_valid(details_json)),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (course_config_id) REFERENCES course_configs(id)
    )`,
    `CREATE INDEX IF NOT EXISTS idx_course_configs_lab_id ON course_configs(lab_id)`,
    `CREATE INDEX IF NOT EXISTS idx_worksheet_versions_course ON worksheet_versions(course_config_id, status)`,
    `CREATE INDEX IF NOT EXISTS idx_rubric_versions_course ON rubric_versions(course_config_id, status)`,
    `CREATE INDEX IF NOT EXISTS idx_syllabus_documents_course ON syllabus_documents(course_config_id, status)`,
    `CREATE INDEX IF NOT EXISTS idx_admin_assets_course ON admin_assets(course_config_id)`,
    `CREATE INDEX IF NOT EXISTS idx_admin_change_sets_course ON admin_change_sets(course_config_id, created_at DESC)`,
    `CREATE INDEX IF NOT EXISTS idx_admin_audit_log_course ON admin_audit_log(course_config_id, created_at DESC)`,
  ];

  for (const statement of statements) {
    await executeSchemaStatement(statement);
  }
}

async function removeSeededLab(labId: string): Promise<void> {
  const courseConfig = await getCourseConfigRow(labId);
  if (courseConfig) {
    await db.execute({
      sql: 'DELETE FROM admin_assets WHERE course_config_id = ?',
      args: [courseConfig.id],
    });
    await db.execute({
      sql: 'DELETE FROM syllabus_documents WHERE course_config_id = ?',
      args: [courseConfig.id],
    });
    await db.execute({
      sql: 'DELETE FROM rubric_versions WHERE course_config_id = ?',
      args: [courseConfig.id],
    });
    await db.execute({
      sql: 'DELETE FROM worksheet_versions WHERE course_config_id = ?',
      args: [courseConfig.id],
    });
    await db.execute({
      sql: 'DELETE FROM admin_change_entries WHERE change_set_id IN (SELECT id FROM admin_change_sets WHERE course_config_id = ?)',
      args: [courseConfig.id],
    });
    await db.execute({
      sql: 'DELETE FROM admin_change_sets WHERE course_config_id = ?',
      args: [courseConfig.id],
    });
    await db.execute({
      sql: 'DELETE FROM admin_audit_log WHERE course_config_id = ?',
      args: [courseConfig.id],
    });
    await db.execute({
      sql: 'DELETE FROM course_configs WHERE id = ?',
      args: [courseConfig.id],
    });
  }

  await db.execute({
    sql: 'DELETE FROM labs WHERE id = ?',
    args: [labId],
  });
}

async function ensureLegacyLabRow(lab: Lab) {
  await db.execute({
    sql: `
      INSERT INTO labs (id, title, structure)
      VALUES (?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        title = excluded.title,
        structure = COALESCE(labs.structure, excluded.structure)
    `,
    args: [lab.id, lab.title, JSON.stringify(lab)],
  });
}

async function getCourseConfigRow(labId: string): Promise<CourseConfigRow | null> {
  const result = await db.execute({
    sql: `
      SELECT
        id,
        lab_id as labId,
        slug,
        title,
        rubric_dir as rubricDir,
        active_syllabus_version_id as activeSyllabusVersionId,
        current_published_worksheet_version_id as currentPublishedWorksheetVersionId,
        current_draft_worksheet_version_id as currentDraftWorksheetVersionId,
        current_published_rubric_version_id as currentPublishedRubricVersionId,
        current_draft_rubric_version_id as currentDraftRubricVersionId,
        created_by as createdBy,
        updated_by as updatedBy,
        published_by as publishedBy,
        created_at as createdAt,
        updated_at as updatedAt,
        published_at as publishedAt
      FROM course_configs
      WHERE lab_id = ?
      LIMIT 1
    `,
    args: [labId],
  });

  return (result.rows[0] as unknown as CourseConfigRow | undefined) || null;
}

async function getNextVersionNumber(table: 'worksheet_versions' | 'rubric_versions', courseConfigId: string): Promise<number> {
  const result = await db.execute({
    sql: `SELECT COALESCE(MAX(version_number), 0) as maxVersion FROM ${table} WHERE course_config_id = ?`,
    args: [courseConfigId],
  });
  const row = (result.rows[0] as DbRow | undefined) || {};
  return toNumber(row.maxVersion, 0) + 1;
}

async function insertCourseConfigShell(args: {
  courseConfigId: string;
  labId: string;
  slug: string;
  title: string;
  rubricDir: string;
  actor: AdminActor;
}) {
  await db.execute({
    sql: `
      INSERT INTO course_configs (
        id, lab_id, slug, title, rubric_dir,
        created_by, updated_by, published_by, published_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    `,
    args: [
      args.courseConfigId,
      args.labId,
      args.slug,
      args.title,
      args.rubricDir,
      args.actor.id,
      args.actor.id,
      args.actor.id,
    ],
  });
}

async function insertWorksheetVersion(args: {
  courseConfigId: string;
  title: string;
  structure: Lab;
  status: 'draft' | 'published' | 'archived';
  versionNumber: number;
  actor: AdminActor;
  publishedAt?: string | null;
}): Promise<string> {
  const id = generateUUID();
  await db.execute({
    sql: `
      INSERT INTO worksheet_versions (
        id, course_config_id, version_number, status, title, structure_json,
        created_by, updated_by, published_by, published_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    args: [
      id,
      args.courseConfigId,
      args.versionNumber,
      args.status,
      args.title,
      JSON.stringify(args.structure),
      args.actor.id,
      args.actor.id,
      args.status === 'published' ? args.actor.id : null,
      args.publishedAt || null,
    ],
  });
  return id;
}

async function insertRubricVersion(args: {
  courseConfigId: string;
  worksheetVersionId: string | null;
  rubric: RubricDefinition;
  status: 'draft' | 'published' | 'archived';
  versionNumber: number;
  actor: AdminActor;
  publishedAt?: string | null;
}): Promise<string> {
  const id = generateUUID();
  const normalized = normalizeRubricDefinition(args.rubric);
  await db.execute({
    sql: `
      INSERT INTO rubric_versions (
        id, course_config_id, worksheet_version_id, version_number, status,
        total_points, rubric_json, llm_description, created_by, updated_by, published_by, published_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    args: [
      id,
      args.courseConfigId,
      args.worksheetVersionId,
      args.versionNumber,
      args.status,
      normalized.totalPoints,
      JSON.stringify(normalized),
      normalized.sections.map((section) => generateSectionDescription(section)).join('\n\n'),
      args.actor.id,
      args.actor.id,
      args.status === 'published' ? args.actor.id : null,
      args.publishedAt || null,
    ],
  });
  return id;
}

async function archiveExistingVersion(table: 'worksheet_versions' | 'rubric_versions', versionId: string | null) {
  if (!versionId) {
    return;
  }

  await db.execute({
    sql: `UPDATE ${table} SET status = 'archived', updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
    args: [versionId],
  });
}

async function recordAuditEvent(courseConfigId: string | null, actor: AdminActor, eventType: string, details: Record<string, unknown>) {
  await db.execute({
    sql: `
      INSERT INTO admin_audit_log (
        id, course_config_id, actor_id, actor_name, actor_role, event_type, details_json
      )
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `,
    args: [
      generateUUID(),
      courseConfigId,
      actor.id,
      actor.name,
      actor.role,
      eventType,
      JSON.stringify(details),
    ],
  });
}

async function recordChangeSet(args: {
  courseConfigId: string;
  actor: AdminActor;
  actionType: AdminActionType;
  entityType: string;
  entityId: string | null;
  summary: string;
  before: unknown;
  after: unknown;
}) {
  const changeSetId = generateUUID();
  await db.execute({
    sql: `
      INSERT INTO admin_change_sets (
        id, course_config_id, actor_id, actor_name, actor_role, action_type, entity_type, entity_id, summary
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    args: [
      changeSetId,
      args.courseConfigId,
      args.actor.id,
      args.actor.name,
      args.actor.role,
      args.actionType,
      args.entityType,
      args.entityId,
      args.summary,
    ],
  });

  const diffEntries = diffValues(args.before, args.after);
  for (const entry of diffEntries) {
    await db.execute({
      sql: `
        INSERT INTO admin_change_entries (id, change_set_id, path, before_json, after_json)
        VALUES (?, ?, ?, ?, ?)
      `,
      args: [
        generateUUID(),
        changeSetId,
        entry.path,
        JSON.stringify(entry.before ?? null),
        JSON.stringify(entry.after ?? null),
      ],
    });
  }
}

async function ensureSeededLab(lab: Lab): Promise<void> {
  await ensureLegacyLabRow(lab);
  const rubricDir = getRubricDirForLab(lab);
  const seedRubric = await loadSeedRubricOrThrow(lab);

  let courseConfig = await getCourseConfigRow(lab.id);
  if (!courseConfig) {
    const courseConfigId = generateUUID();
    const slug = slugify(lab.title || lab.id);
    await insertCourseConfigShell({
      courseConfigId,
      labId: lab.id,
      slug,
      title: lab.title,
      rubricDir,
      actor: SYSTEM_ACTOR,
    });

    const publishedWorksheetId = await insertWorksheetVersion({
      courseConfigId,
      title: lab.title,
      structure: lab,
      status: 'published',
      versionNumber: 1,
      actor: SYSTEM_ACTOR,
      publishedAt: new Date().toISOString(),
    });
    const publishedRubricId = await insertRubricVersion({
      courseConfigId,
      worksheetVersionId: publishedWorksheetId,
      rubric: seedRubric,
      status: 'published',
      versionNumber: 1,
      actor: SYSTEM_ACTOR,
      publishedAt: new Date().toISOString(),
    });
    const draftWorksheetId = await insertWorksheetVersion({
      courseConfigId,
      title: lab.title,
      structure: lab,
      status: 'draft',
      versionNumber: 2,
      actor: SYSTEM_ACTOR,
    });
    const draftRubricId = await insertRubricVersion({
      courseConfigId,
      worksheetVersionId: draftWorksheetId,
      rubric: seedRubric,
      status: 'draft',
      versionNumber: 2,
      actor: SYSTEM_ACTOR,
    });

    await db.execute({
      sql: `
        UPDATE course_configs
        SET
          current_published_worksheet_version_id = ?,
          current_draft_worksheet_version_id = ?,
          current_published_rubric_version_id = ?,
          current_draft_rubric_version_id = ?,
          updated_by = ?,
          published_by = ?,
          published_at = CURRENT_TIMESTAMP,
          updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `,
      args: [
        publishedWorksheetId,
        draftWorksheetId,
        publishedRubricId,
        draftRubricId,
        SYSTEM_ACTOR.id,
        SYSTEM_ACTOR.id,
        courseConfigId,
      ],
    });

    await recordAuditEvent(courseConfigId, SYSTEM_ACTOR, 'bootstrap', { labId: lab.id });
    return;
  }

  const updates: string[] = [];
  const updateArgs: Array<string | null> = [];

  if (courseConfig.rubricDir !== rubricDir) {
    updates.push('rubric_dir = ?');
    updateArgs.push(rubricDir);
  }
  if (courseConfig.title !== lab.title) {
    updates.push('title = ?');
    updateArgs.push(lab.title);
  }

  if (!courseConfig.currentPublishedWorksheetVersionId) {
    const publishedWorksheetId = await insertWorksheetVersion({
      courseConfigId: courseConfig.id,
      title: lab.title,
      structure: lab,
      status: 'published',
      versionNumber: await getNextVersionNumber('worksheet_versions', courseConfig.id),
      actor: SYSTEM_ACTOR,
      publishedAt: new Date().toISOString(),
    });
    updates.push('current_published_worksheet_version_id = ?');
    updateArgs.push(publishedWorksheetId);
  }

  if (!courseConfig.currentDraftWorksheetVersionId) {
    const draftWorksheetId = await insertWorksheetVersion({
      courseConfigId: courseConfig.id,
      title: lab.title,
      structure: lab,
      status: 'draft',
      versionNumber: await getNextVersionNumber('worksheet_versions', courseConfig.id),
      actor: SYSTEM_ACTOR,
    });
    updates.push('current_draft_worksheet_version_id = ?');
    updateArgs.push(draftWorksheetId);
  }

  if (!courseConfig.currentPublishedRubricVersionId) {
    const publishedRubricId = await insertRubricVersion({
      courseConfigId: courseConfig.id,
      worksheetVersionId: courseConfig.currentPublishedWorksheetVersionId,
      rubric: seedRubric,
      status: 'published',
      versionNumber: await getNextVersionNumber('rubric_versions', courseConfig.id),
      actor: SYSTEM_ACTOR,
      publishedAt: new Date().toISOString(),
    });
    updates.push('current_published_rubric_version_id = ?');
    updateArgs.push(publishedRubricId);
  }

  if (!courseConfig.currentDraftRubricVersionId) {
    const draftRubricId = await insertRubricVersion({
      courseConfigId: courseConfig.id,
      worksheetVersionId: courseConfig.currentDraftWorksheetVersionId,
      rubric: seedRubric,
      status: 'draft',
      versionNumber: await getNextVersionNumber('rubric_versions', courseConfig.id),
      actor: SYSTEM_ACTOR,
    });
    updates.push('current_draft_rubric_version_id = ?');
    updateArgs.push(draftRubricId);
  }

  if (updates.length > 0) {
    await db.execute(`UPDATE course_configs SET ${updates.join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [
      ...updateArgs,
      courseConfig.id,
    ]);
  }
}

async function ensureAdminReadyInternal(): Promise<void> {
  await ensureSchema();
  for (const labId of REMOVED_SEEDED_LAB_IDS) {
    await removeSeededLab(labId);
  }
  const labs = getSeedLabs();
  for (const lab of labs) {
    await ensureSeededLab(lab);
  }
}

export async function ensureAdminReady(): Promise<void> {
  if (!ensureReadyPromise) {
    ensureReadyPromise = ensureAdminReadyInternal().catch((error) => {
      ensureReadyPromise = null;
      throw error;
    });
  }
  await ensureReadyPromise;
}

export async function createAdminLab(args: { labId: string; title: string; actor: AdminActor }): Promise<AdminLabBundle> {
  await ensureAdminReady();
  const existing = await getCourseConfigRow(args.labId);
  if (existing) {
    throw new Error(`Lab ${args.labId} already exists.`);
  }

  const emptyLab: Lab = {
    id: args.labId,
    title: args.title,
    sections: [
      {
        id: 'sec-1',
        title: 'Section 1',
        description: 'Add instructions for this section.',
        fields: [
          {
            id: 'question_1',
            label: 'Question 1',
            type: 'textarea',
            required: true,
          },
        ],
      },
    ],
  };

  await ensureLegacyLabRow(emptyLab);
  const courseConfigId = generateUUID();
  await insertCourseConfigShell({
    courseConfigId,
    labId: emptyLab.id,
    slug: slugify(emptyLab.title || emptyLab.id),
    title: emptyLab.title,
    rubricDir: getRubricDirForLab(emptyLab),
    actor: args.actor,
  });
  const publishedWorksheetId = await insertWorksheetVersion({
    courseConfigId,
    title: emptyLab.title,
    structure: emptyLab,
    status: 'published',
    versionNumber: 1,
    actor: args.actor,
    publishedAt: new Date().toISOString(),
  });
  const initialRubric = createStructuredRubricFromLab(emptyLab);
  const publishedRubricId = await insertRubricVersion({
    courseConfigId,
    worksheetVersionId: publishedWorksheetId,
    rubric: initialRubric,
    status: 'published',
    versionNumber: 1,
    actor: args.actor,
    publishedAt: new Date().toISOString(),
  });
  const draftWorksheetId = await insertWorksheetVersion({
    courseConfigId,
    title: emptyLab.title,
    structure: emptyLab,
    status: 'draft',
    versionNumber: 2,
    actor: args.actor,
  });
  const draftRubricId = await insertRubricVersion({
    courseConfigId,
    worksheetVersionId: draftWorksheetId,
    rubric: initialRubric,
    status: 'draft',
    versionNumber: 2,
    actor: args.actor,
  });

  await db.execute({
    sql: `
      UPDATE course_configs
      SET
        current_published_worksheet_version_id = ?,
        current_draft_worksheet_version_id = ?,
        current_published_rubric_version_id = ?,
        current_draft_rubric_version_id = ?,
        updated_by = ?,
        published_by = ?,
        published_at = CURRENT_TIMESTAMP,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `,
    args: [
      publishedWorksheetId,
      draftWorksheetId,
      publishedRubricId,
      draftRubricId,
      args.actor.id,
      args.actor.id,
      courseConfigId,
    ],
  });

  await recordChangeSet({
    courseConfigId,
    actor: args.actor,
    actionType: 'publish',
    entityType: 'lab',
    entityId: args.labId,
    summary: 'Created a new authoring lab shell',
    before: null,
    after: { worksheet: emptyLab, rubric: initialRubric },
  });
  await recordAuditEvent(courseConfigId, args.actor, 'lab_create', { labId: args.labId });

  return getAdminLabBundle(args.labId);
}

async function getWorksheetVersionById(versionId: string | null): Promise<WorksheetVersionRecord | null> {
  if (!versionId) {
    return null;
  }

  const result = await db.execute({
    sql: `
      SELECT
        id,
        version_number as versionNumber,
        status,
        title,
        structure_json as structureJson,
        created_by as createdBy,
        updated_by as updatedBy,
        published_by as publishedBy,
        created_at as createdAt,
        updated_at as updatedAt,
        published_at as publishedAt
      FROM worksheet_versions
      WHERE id = ?
      LIMIT 1
    `,
    args: [versionId],
  });
  const row = (result.rows[0] as DbRow | undefined) || null;
  if (!row) {
    return null;
  }

  return {
    id: String(row.id),
    versionNumber: toNumber(row.versionNumber),
    status: String(row.status) as WorksheetVersionRecord['status'],
    title: String(row.title),
    structure: safeParseJson<Lab>(row.structureJson, { id: '', title: '', sections: [] }),
    createdBy: row.createdBy ? String(row.createdBy) : null,
    updatedBy: row.updatedBy ? String(row.updatedBy) : null,
    publishedBy: row.publishedBy ? String(row.publishedBy) : null,
    createdAt: String(row.createdAt),
    updatedAt: String(row.updatedAt),
    publishedAt: row.publishedAt ? String(row.publishedAt) : null,
  };
}

async function getRubricVersionById(versionId: string | null): Promise<RubricVersionRecord | null> {
  if (!versionId) {
    return null;
  }

  const result = await db.execute({
    sql: `
      SELECT
        id,
        worksheet_version_id as worksheetVersionId,
        version_number as versionNumber,
        status,
        total_points as totalPoints,
        rubric_json as rubricJson,
        created_by as createdBy,
        updated_by as updatedBy,
        published_by as publishedBy,
        created_at as createdAt,
        updated_at as updatedAt,
        published_at as publishedAt
      FROM rubric_versions
      WHERE id = ?
      LIMIT 1
    `,
    args: [versionId],
  });
  const row = (result.rows[0] as DbRow | undefined) || null;
  if (!row) {
    return null;
  }

  return {
    id: String(row.id),
    worksheetVersionId: row.worksheetVersionId ? String(row.worksheetVersionId) : null,
    versionNumber: toNumber(row.versionNumber),
    status: String(row.status) as RubricVersionRecord['status'],
    totalPoints: toNumber(row.totalPoints),
    rubric: normalizeRubricDefinition(
      safeParseJson<RubricDefinition>(row.rubricJson, {
        courseTitle: '',
        courseId: null,
        assignmentId: null,
        totalPoints: 0,
        sections: [],
      }),
    ),
    createdBy: row.createdBy ? String(row.createdBy) : null,
    updatedBy: row.updatedBy ? String(row.updatedBy) : null,
    publishedBy: row.publishedBy ? String(row.publishedBy) : null,
    createdAt: String(row.createdAt),
    updatedAt: String(row.updatedAt),
    publishedAt: row.publishedAt ? String(row.publishedAt) : null,
  };
}

async function getRubricVersionByWorksheetVersionId(
  courseConfigId: string,
  worksheetVersionId: string | null,
): Promise<RubricVersionRecord | null> {
  if (!worksheetVersionId) {
    return null;
  }

  const result = await db.execute({
    sql: `
      SELECT id
      FROM rubric_versions
      WHERE course_config_id = ? AND worksheet_version_id = ? AND status IN ('published', 'archived')
      ORDER BY version_number DESC
      LIMIT 1
    `,
    args: [courseConfigId, worksheetVersionId],
  });

  const rubricVersionId = (result.rows[0] as DbRow | undefined)?.id;
  return getRubricVersionById(rubricVersionId ? String(rubricVersionId) : null);
}

async function getSyllabusDocuments(courseConfigId: string): Promise<SyllabusDocumentVersion[]> {
  const result = await db.execute({
    sql: `
      SELECT
        id,
        version_number as versionNumber,
        file_name as fileName,
        mime_type as mimeType,
        status,
        canvas_file_id as canvasFileId,
        canvas_folder_id as canvasFolderId,
        storage_url as storageUrl,
        created_by as createdBy,
        activated_by as activatedBy,
        created_at as createdAt,
        activated_at as activatedAt
      FROM syllabus_documents
      WHERE course_config_id = ?
      ORDER BY version_number DESC
    `,
    args: [courseConfigId],
  });

  return (result.rows as DbRow[]).map((row) => ({
    id: String(row.id),
    versionNumber: toNumber(row.versionNumber),
    fileName: String(row.fileName),
    mimeType: row.mimeType ? String(row.mimeType) : 'application/octet-stream',
    status: String(row.status) as SyllabusDocumentVersion['status'],
    canvasFileId: row.canvasFileId ? String(row.canvasFileId) : null,
    canvasFolderId: row.canvasFolderId ? String(row.canvasFolderId) : null,
    storageUrl: row.storageUrl ? String(row.storageUrl) : null,
    createdBy: row.createdBy ? String(row.createdBy) : null,
    activatedBy: row.activatedBy ? String(row.activatedBy) : null,
    createdAt: String(row.createdAt),
    activatedAt: row.activatedAt ? String(row.activatedAt) : null,
  }));
}

async function getAssets(courseConfigId: string): Promise<AdminAssetRecord[]> {
  const result = await db.execute({
    sql: `
      SELECT
        id,
        entity_type as entityType,
        entity_id as entityId,
        file_name as fileName,
        mime_type as mimeType,
        canvas_file_id as canvasFileId,
        canvas_folder_id as canvasFolderId,
        storage_url as storageUrl,
        metadata_json as metadataJson,
        created_by as createdBy,
        created_at as createdAt
      FROM admin_assets
      WHERE course_config_id = ?
      ORDER BY created_at DESC
    `,
    args: [courseConfigId],
  });

  return (result.rows as DbRow[]).map((row) => ({
    id: String(row.id),
    entityType: String(row.entityType) as AdminAssetRecord['entityType'],
    entityId: row.entityId ? String(row.entityId) : null,
    fileName: String(row.fileName),
    mimeType: row.mimeType ? String(row.mimeType) : 'application/octet-stream',
    canvasFileId: row.canvasFileId ? String(row.canvasFileId) : null,
    canvasFolderId: row.canvasFolderId ? String(row.canvasFolderId) : null,
    storageUrl: row.storageUrl ? String(row.storageUrl) : null,
    metadata: safeParseJson<Record<string, unknown>>(row.metadataJson, {}),
    createdBy: row.createdBy ? String(row.createdBy) : null,
    createdAt: String(row.createdAt),
  }));
}

async function getMutablePayload(labId: string): Promise<{ course: CourseConfigRow; payload: MutableLabPayload }> {
  await ensureAdminReady();
  const course = await getCourseConfigRow(labId);
  if (!course) {
    throw new Error(`Lab ${labId} is not configured`);
  }

  const draftWorksheet = await getWorksheetVersionById(course.currentDraftWorksheetVersionId);
  const draftRubric = await getRubricVersionById(course.currentDraftRubricVersionId);
  if (!draftWorksheet || !draftRubric) {
    throw new Error(`Lab ${labId} is missing draft content`);
  }

  return {
    course,
    payload: {
      title: draftWorksheet.title,
      worksheet: draftWorksheet.structure,
      rubric: draftRubric.rubric,
    },
  };
}

export async function listAdminLabs(): Promise<AdminLabSummary[]> {
  await ensureAdminReady();

  const result = await db.execute({
    sql: `
      SELECT
        id,
        lab_id as labId,
        slug,
        title,
        rubric_dir as rubricDir,
        active_syllabus_version_id as activeSyllabusVersionId,
        current_published_worksheet_version_id as currentPublishedWorksheetVersionId,
        current_draft_worksheet_version_id as currentDraftWorksheetVersionId,
        current_published_rubric_version_id as currentPublishedRubricVersionId,
        current_draft_rubric_version_id as currentDraftRubricVersionId,
        created_by as createdBy,
        updated_by as updatedBy,
        published_by as publishedBy,
        created_at as createdAt,
        updated_at as updatedAt,
        published_at as publishedAt
      FROM course_configs
      ORDER BY title ASC
    `,
  });

  const rows = result.rows as unknown as CourseConfigRow[];
  const userNames = await lookupUserNames(rows.flatMap((row) => [row.updatedBy as string | null, row.publishedBy as string | null]));
  return rows.map((row) => getSummaryFromCourseRow(row, userNames));
}

export async function listPublishedLabs(): Promise<Lab[]> {
  await ensureAdminReady();
  const summaries = await listAdminLabs();
  const labs = await Promise.all(summaries.map((summary) => getPublishedLab(summary.labId)));
  return labs.filter((lab): lab is NonNullable<typeof lab> => Boolean(lab?.worksheet)).map((lab) => lab.worksheet);
}

export async function getPublishedLab(labId: string): Promise<{ summary: AdminLabSummary; worksheet: Lab; rubric: RubricDefinition | null; syllabus: SyllabusDocumentVersion | null } | null> {
  await ensureAdminReady();
  const course = await getCourseConfigRow(labId);
  if (!course) {
    return null;
  }

  const userNames = await lookupUserNames([course.updatedBy as string | null, course.publishedBy as string | null]);
  const summary = getSummaryFromCourseRow(course, userNames);
  const worksheet = await getWorksheetVersionById(course.currentPublishedWorksheetVersionId);
  const rubric = await getRubricVersionById(course.currentPublishedRubricVersionId);
  const syllabusDocs = await getSyllabusDocuments(course.id);
  const activeSyllabus = syllabusDocs.find((doc) => doc.status === 'active') || null;

  if (!worksheet) {
    return null;
  }

  return {
    summary,
    worksheet: worksheet.structure,
    rubric: rubric?.rubric || null,
    syllabus: activeSyllabus,
  };
}

export async function getAdminLabBundle(labId: string): Promise<AdminLabBundle> {
  await ensureAdminReady();
  const course = await getCourseConfigRow(labId);
  if (!course) {
    throw new Error(`Lab ${labId} not found`);
  }

  const userNames = await lookupUserNames([course.updatedBy as string | null, course.publishedBy as string | null]);

  return {
    summary: getSummaryFromCourseRow(course, userNames),
    draftWorksheet: await getWorksheetVersionById(course.currentDraftWorksheetVersionId),
    publishedWorksheet: await getWorksheetVersionById(course.currentPublishedWorksheetVersionId),
    draftRubric: await getRubricVersionById(course.currentDraftRubricVersionId),
    publishedRubric: await getRubricVersionById(course.currentPublishedRubricVersionId),
    syllabusDocuments: await getSyllabusDocuments(course.id),
    assets: await getAssets(course.id),
  };
}

async function updateDraftVersions(course: CourseConfigRow, payload: MutableLabPayload, actor: AdminActor) {
  await db.execute({
    sql: `
      UPDATE worksheet_versions
      SET title = ?, structure_json = ?, updated_by = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `,
    args: [payload.title, JSON.stringify(payload.worksheet), actor.id, course.currentDraftWorksheetVersionId],
  });

  const normalizedRubric = normalizeRubricDefinition(payload.rubric);
  await db.execute({
    sql: `
      UPDATE rubric_versions
      SET worksheet_version_id = ?, total_points = ?, rubric_json = ?, llm_description = ?, updated_by = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `,
    args: [
      course.currentDraftWorksheetVersionId,
      normalizedRubric.totalPoints,
      JSON.stringify(normalizedRubric),
      normalizedRubric.sections.map((section) => generateSectionDescription(section)).join('\n\n'),
      actor.id,
      course.currentDraftRubricVersionId,
    ],
  });

  await db.execute({
    sql: `
      UPDATE course_configs
      SET title = ?, updated_by = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `,
    args: [payload.title, actor.id, course.id],
  });
}

export async function saveLabDraft(labId: string, payload: SaveDraftPayload, actor: AdminActor): Promise<AdminLabBundle> {
  const { course, payload: beforePayload } = await getMutablePayload(labId);
  const nextPayload: MutableLabPayload = {
    title: payload.worksheet.title,
    worksheet: payload.worksheet,
    rubric: normalizeRubricDefinition(payload.rubric),
  };

  await updateDraftVersions(course, nextPayload, actor);
  await recordChangeSet({
    courseConfigId: course.id,
    actor,
    actionType: 'draft_save',
    entityType: 'lab',
    entityId: labId,
    summary: 'Saved worksheet and rubric draft changes',
    before: beforePayload,
    after: nextPayload,
  });
  await recordAuditEvent(course.id, actor, 'draft_save', { labId });

  return getAdminLabBundle(labId);
}

async function syncPublishedLabTable(labId: string, title: string, worksheet: Lab) {
  await db.execute({
    sql: `
      INSERT INTO labs (id, title, structure)
      VALUES (?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET title = excluded.title, structure = excluded.structure
    `,
    args: [labId, title, JSON.stringify(worksheet)],
  });
}

export async function publishLabDraft(labId: string, actor: AdminActor): Promise<AdminLabBundle> {
  const draftState = await getMutablePayload(labId);
  const course = draftState.course;
  const currentPublished = await getPublishedLab(labId);
  const publishTimestamp = new Date().toISOString();

  await archiveExistingVersion('worksheet_versions', course.currentPublishedWorksheetVersionId);
  await archiveExistingVersion('worksheet_versions', course.currentDraftWorksheetVersionId);
  await archiveExistingVersion('rubric_versions', course.currentPublishedRubricVersionId);
  await archiveExistingVersion('rubric_versions', course.currentDraftRubricVersionId);

  const nextPublishedWorksheetId = await insertWorksheetVersion({
    courseConfigId: course.id,
    title: draftState.payload.title,
    structure: draftState.payload.worksheet,
    status: 'published',
    versionNumber: await getNextVersionNumber('worksheet_versions', course.id),
    actor,
    publishedAt: publishTimestamp,
  });
  const nextPublishedRubricId = await insertRubricVersion({
    courseConfigId: course.id,
    worksheetVersionId: nextPublishedWorksheetId,
    rubric: draftState.payload.rubric,
    status: 'published',
    versionNumber: await getNextVersionNumber('rubric_versions', course.id),
    actor,
    publishedAt: publishTimestamp,
  });
  const nextDraftWorksheetId = await insertWorksheetVersion({
    courseConfigId: course.id,
    title: draftState.payload.title,
    structure: draftState.payload.worksheet,
    status: 'draft',
    versionNumber: await getNextVersionNumber('worksheet_versions', course.id),
    actor,
  });
  const nextDraftRubricId = await insertRubricVersion({
    courseConfigId: course.id,
    worksheetVersionId: nextDraftWorksheetId,
    rubric: draftState.payload.rubric,
    status: 'draft',
    versionNumber: await getNextVersionNumber('rubric_versions', course.id),
    actor,
  });

  await db.execute({
    sql: `
      UPDATE course_configs
      SET
        title = ?,
        current_published_worksheet_version_id = ?,
        current_draft_worksheet_version_id = ?,
        current_published_rubric_version_id = ?,
        current_draft_rubric_version_id = ?,
        updated_by = ?,
        published_by = ?,
        updated_at = CURRENT_TIMESTAMP,
        published_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `,
    args: [
      draftState.payload.title,
      nextPublishedWorksheetId,
      nextDraftWorksheetId,
      nextPublishedRubricId,
      nextDraftRubricId,
      actor.id,
      actor.id,
      course.id,
    ],
  });

  await syncPublishedLabTable(labId, draftState.payload.title, draftState.payload.worksheet);

  await recordChangeSet({
    courseConfigId: course.id,
    actor,
    actionType: 'publish',
    entityType: 'lab',
    entityId: labId,
    summary: 'Published draft changes to students',
    before: currentPublished ? { worksheet: currentPublished.worksheet, rubric: currentPublished.rubric } : null,
    after: { worksheet: draftState.payload.worksheet, rubric: draftState.payload.rubric },
  });
  await recordAuditEvent(course.id, actor, 'publish', { labId, publishedAt: publishTimestamp });

  return getAdminLabBundle(labId);
}

export async function rollbackLab(labId: string, actor: AdminActor, targetPublishedWorksheetVersionId?: string | null): Promise<AdminLabBundle> {
  await ensureAdminReady();
  const course = await getCourseConfigRow(labId);
  if (!course) {
    throw new Error(`Lab ${labId} not found`);
  }

  const publishedWorksheetResult = await db.execute({
    sql: `
      SELECT id
      FROM worksheet_versions
      WHERE course_config_id = ? AND status IN ('published', 'archived')
      ORDER BY version_number DESC
    `,
    args: [course.id],
  });
  const publishedIds = (publishedWorksheetResult.rows as DbRow[]).map((row) => String(row.id));
  const targetWorksheetId = targetPublishedWorksheetVersionId || publishedIds.find((id) => id !== course.currentPublishedWorksheetVersionId);
  if (!targetWorksheetId) {
    throw new Error('No previous published worksheet version is available for rollback.');
  }

  const targetWorksheet = await getWorksheetVersionById(targetWorksheetId);
  if (!targetWorksheet) {
    throw new Error('Target worksheet version not found.');
  }

  const targetRubric = await getRubricVersionByWorksheetVersionId(course.id, targetWorksheet.id);
  if (!targetRubric) {
    throw new Error('Target rubric version not found for the selected worksheet version.');
  }

  const beforeState = await getPublishedLab(labId);
  await archiveExistingVersion('worksheet_versions', course.currentPublishedWorksheetVersionId);
  await archiveExistingVersion('worksheet_versions', course.currentDraftWorksheetVersionId);
  await archiveExistingVersion('rubric_versions', course.currentPublishedRubricVersionId);
  await archiveExistingVersion('rubric_versions', course.currentDraftRubricVersionId);

  const rollbackTimestamp = new Date().toISOString();
  const newPublishedWorksheetId = await insertWorksheetVersion({
    courseConfigId: course.id,
    title: targetWorksheet.title,
    structure: targetWorksheet.structure,
    status: 'published',
    versionNumber: await getNextVersionNumber('worksheet_versions', course.id),
    actor,
    publishedAt: rollbackTimestamp,
  });
  const newPublishedRubricId = await insertRubricVersion({
    courseConfigId: course.id,
    worksheetVersionId: newPublishedWorksheetId,
    rubric: targetRubric.rubric,
    status: 'published',
    versionNumber: await getNextVersionNumber('rubric_versions', course.id),
    actor,
    publishedAt: rollbackTimestamp,
  });
  const newDraftWorksheetId = await insertWorksheetVersion({
    courseConfigId: course.id,
    title: targetWorksheet.title,
    structure: targetWorksheet.structure,
    status: 'draft',
    versionNumber: await getNextVersionNumber('worksheet_versions', course.id),
    actor,
  });
  const newDraftRubricId = await insertRubricVersion({
    courseConfigId: course.id,
    worksheetVersionId: newDraftWorksheetId,
    rubric: targetRubric.rubric,
    status: 'draft',
    versionNumber: await getNextVersionNumber('rubric_versions', course.id),
    actor,
  });

  await db.execute({
    sql: `
      UPDATE course_configs
      SET
        title = ?,
        current_published_worksheet_version_id = ?,
        current_draft_worksheet_version_id = ?,
        current_published_rubric_version_id = ?,
        current_draft_rubric_version_id = ?,
        updated_by = ?,
        published_by = ?,
        updated_at = CURRENT_TIMESTAMP,
        published_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `,
    args: [
      targetWorksheet.title,
      newPublishedWorksheetId,
      newDraftWorksheetId,
      newPublishedRubricId,
      newDraftRubricId,
      actor.id,
      actor.id,
      course.id,
    ],
  });

  await syncPublishedLabTable(labId, targetWorksheet.title, targetWorksheet.structure);
  await recordChangeSet({
    courseConfigId: course.id,
    actor,
    actionType: 'rollback',
    entityType: 'lab',
    entityId: labId,
    summary: `Rolled back to worksheet version ${targetWorksheet.versionNumber}`,
    before: beforeState ? { worksheet: beforeState.worksheet, rubric: beforeState.rubric } : null,
    after: { worksheet: targetWorksheet.structure, rubric: targetRubric.rubric },
  });
  await recordAuditEvent(course.id, actor, 'rollback', {
    labId,
    targetWorksheetVersionId: targetWorksheet.id,
    targetRubricVersionId: targetRubric.id,
  });

  return getAdminLabBundle(labId);
}

export async function getAdminLabHistory(labId: string): Promise<HistoryBundle> {
  await ensureAdminReady();
  const course = await getCourseConfigRow(labId);
  if (!course) {
    throw new Error(`Lab ${labId} not found`);
  }

  const changeResult = await db.execute({
    sql: `
      SELECT
        id,
        action_type as actionType,
        entity_type as entityType,
        entity_id as entityId,
        summary,
        actor_id as actorId,
        actor_name as actorName,
        actor_role as actorRole,
        created_at as createdAt
      FROM admin_change_sets
      WHERE course_config_id = ?
      ORDER BY created_at DESC
    `,
    args: [course.id],
  });

  const changes: ChangeSetRecord[] = [];
  for (const row of changeResult.rows as DbRow[]) {
    const entryResult = await db.execute({
      sql: `
        SELECT id, path, before_json as beforeJson, after_json as afterJson
        FROM admin_change_entries
        WHERE change_set_id = ?
        ORDER BY path ASC
      `,
      args: [String(row.id)],
    });
    const entries: ChangeEntryRecord[] = (entryResult.rows as DbRow[]).map((entry) => ({
      id: String(entry.id),
      path: String(entry.path),
      beforeJson: safeParseJson(entry.beforeJson, null),
      afterJson: safeParseJson(entry.afterJson, null),
    }));

    changes.push({
      id: String(row.id),
      actionType: String(row.actionType) as AdminActionType,
      entityType: String(row.entityType),
      entityId: row.entityId ? String(row.entityId) : null,
      summary: String(row.summary),
      actorId: row.actorId ? String(row.actorId) : null,
      actorName: row.actorName ? String(row.actorName) : null,
      actorRole: row.actorRole ? String(row.actorRole) : null,
      createdAt: String(row.createdAt),
      entries,
    });
  }

  const auditResult = await db.execute({
    sql: `
      SELECT
        id,
        event_type as eventType,
        actor_id as actorId,
        actor_name as actorName,
        actor_role as actorRole,
        details_json as detailsJson,
        created_at as createdAt
      FROM admin_audit_log
      WHERE course_config_id = ?
      ORDER BY created_at DESC
    `,
    args: [course.id],
  });

  const audit: AuditLogRecord[] = (auditResult.rows as DbRow[]).map((row) => ({
    id: String(row.id),
    eventType: String(row.eventType),
    actorId: row.actorId ? String(row.actorId) : null,
    actorName: row.actorName ? String(row.actorName) : null,
    actorRole: row.actorRole ? String(row.actorRole) : null,
    details: safeParseJson<Record<string, unknown>>(row.detailsJson, {}),
    createdAt: String(row.createdAt),
  }));

  return { changes, audit };
}

export async function uploadLabAsset(args: {
  labId: string;
  actor: AdminActor;
  fileName: string;
  mimeType: string;
  content: ArrayBuffer;
  entityType?: AdminAssetRecord['entityType'];
  entityId?: string | null;
  metadata?: Record<string, unknown>;
}): Promise<AdminAssetRecord> {
  await ensureAdminReady();
  const course = await getCourseConfigRow(args.labId);
  if (!course) {
    throw new Error(`Lab ${args.labId} not found`);
  }

  const upload = await uploadCourseFile({
    folderSegments: [args.labId, 'assets'],
    fileName: args.fileName,
    mimeType: args.mimeType,
    content: args.content,
  });

  const id = generateUUID();
  const metadata = args.metadata || {};
  await db.execute({
    sql: `
      INSERT INTO admin_assets (
        id, course_config_id, rubric_version_id, entity_type, entity_id, file_name, mime_type,
        canvas_file_id, canvas_folder_id, storage_url, metadata_json, created_by
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    args: [
      id,
      course.id,
      course.currentDraftRubricVersionId,
      args.entityType || 'rubric',
      args.entityId || null,
      args.fileName,
      args.mimeType,
      String(upload.fileId),
      String(upload.folderId),
      upload.url,
      JSON.stringify(metadata),
      args.actor.id,
    ],
  });

  const assetRecord: AdminAssetRecord = {
    id,
    entityType: args.entityType || 'rubric',
    entityId: args.entityId || null,
    fileName: args.fileName,
    mimeType: args.mimeType,
    canvasFileId: String(upload.fileId),
    canvasFolderId: String(upload.folderId),
    storageUrl: upload.url,
    metadata,
    createdBy: args.actor.id,
    createdAt: new Date().toISOString(),
  };

  await recordChangeSet({
    courseConfigId: course.id,
    actor: args.actor,
    actionType: 'asset_upload',
    entityType: 'asset',
    entityId: id,
    summary: `Uploaded reference asset ${args.fileName}`,
    before: null,
    after: assetRecord,
  });
  await recordAuditEvent(course.id, args.actor, 'asset_upload', { labId: args.labId, assetId: id });

  return assetRecord;
}

export async function uploadLabSyllabus(args: {
  labId: string;
  actor: AdminActor;
  fileName: string;
  mimeType: string;
  content: ArrayBuffer;
}): Promise<SyllabusDocumentVersion> {
  await ensureAdminReady();
  const course = await getCourseConfigRow(args.labId);
  if (!course) {
    throw new Error(`Lab ${args.labId} not found`);
  }

  const upload = await uploadCourseFile({
    folderSegments: [args.labId, 'syllabus'],
    fileName: args.fileName,
    mimeType: args.mimeType,
    content: args.content,
  });

  const result = await db.execute({
    sql: `SELECT COALESCE(MAX(version_number), 0) as maxVersion FROM syllabus_documents WHERE course_config_id = ?`,
    args: [course.id],
  });
  const versionNumber = toNumber((result.rows[0] as DbRow | undefined)?.maxVersion, 0) + 1;

  await db.execute({
    sql: `UPDATE syllabus_documents SET status = 'archived' WHERE course_config_id = ? AND status = 'active'`,
    args: [course.id],
  });

  const documentId = generateUUID();
  await db.execute({
    sql: `
      INSERT INTO syllabus_documents (
        id, course_config_id, version_number, file_name, mime_type, status,
        canvas_file_id, canvas_folder_id, storage_url, created_by, activated_by, activated_at
      )
      VALUES (?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    `,
    args: [
      documentId,
      course.id,
      versionNumber,
      args.fileName,
      args.mimeType,
      String(upload.fileId),
      String(upload.folderId),
      upload.url,
      args.actor.id,
      args.actor.id,
    ],
  });
  await db.execute({
    sql: `
      UPDATE course_configs
      SET active_syllabus_version_id = ?, updated_by = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `,
    args: [documentId, args.actor.id, course.id],
  });

  const syllabusRecord: SyllabusDocumentVersion = {
    id: documentId,
    versionNumber,
    fileName: args.fileName,
    mimeType: args.mimeType,
    status: 'active',
    canvasFileId: String(upload.fileId),
    canvasFolderId: String(upload.folderId),
    storageUrl: upload.url,
    createdBy: args.actor.id,
    activatedBy: args.actor.id,
    createdAt: new Date().toISOString(),
    activatedAt: new Date().toISOString(),
  };

  await recordChangeSet({
    courseConfigId: course.id,
    actor: args.actor,
    actionType: 'syllabus_upload',
    entityType: 'syllabus',
    entityId: documentId,
    summary: `Uploaded syllabus version ${versionNumber}`,
    before: null,
    after: syllabusRecord,
  });
  await recordAuditEvent(course.id, args.actor, 'syllabus_upload', { labId: args.labId, syllabusId: documentId });

  return syllabusRecord;
}

export async function importLabRubricFromYaml(labId: string, actor: AdminActor): Promise<AdminLabBundle> {
  const bundle = await getAdminLabBundle(labId);
  if (!bundle.draftWorksheet) {
    throw new Error('Draft worksheet not found');
  }
  const yamlRubric = await readRubricYamlForLab(bundle.draftWorksheet.structure);
  if (!yamlRubric) {
    throw new Error('No valid non-placeholder rubric YAML file was found for this lab.');
  }

  const nextPayload: SaveDraftPayload = {
    worksheet: bundle.draftWorksheet.structure,
    rubric: yamlRubric,
  };
  const updatedBundle = await saveLabDraft(labId, nextPayload, actor);
  const course = await getCourseConfigRow(labId);
  if (course) {
    await recordAuditEvent(course.id, actor, 'yaml_import', { labId });
  }
  return updatedBundle;
}

export async function exportLabRubricToYaml(labId: string, actor: AdminActor): Promise<{ filePath: string; yaml: string }> {
  const published = await getPublishedLab(labId);
  if (!published || !published.rubric) {
    throw new Error('Published rubric not found');
  }

  const rubricDir = published.summary.rubricDir || getRubricDirForLab(published.worksheet);
  const targetDir = path.join(getRubricsRoot(), rubricDir);
  await fs.mkdir(targetDir, { recursive: true });
  const filePath = path.join(targetDir, 'main.yaml');
  const yaml = toYamlDocument(published.summary, published.rubric);
  await fs.writeFile(filePath, yaml, 'utf8');

  const course = await getCourseConfigRow(labId);
  if (course) {
    await recordAuditEvent(course.id, actor, 'yaml_export', { labId, filePath });
  }

  return { filePath, yaml };
}
