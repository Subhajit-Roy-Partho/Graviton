export type Role = 'student' | 'ta' | 'professor';

export interface User {
  id: string;
  username: string;
  name: string;
  role: Role;
  section?: string; 
  groupId?: number;
  assignedSections?: string[];
  ociId?: string;
}

export interface SubmissionSectionGrade {
  sectionId: string;
  score: number;
  totalScore: number;
  comment: string;
}

export interface AnswerKeyFieldReference {
  fieldId: string;
  expected: string;
}

export interface AnswerKeySection {
  sectionId: string;
  summary: string;
  fieldReferences: AnswerKeyFieldReference[];
}

export interface AnswerKey {
  labId: string;
  title: string;
  sections: AnswerKeySection[];
}

export interface LabField {
  id: string;
  label: string;
  type: 'number' | 'text' | 'textarea' | 'equation' | 'table' | 'content' | 'whiteboard';
  placeholder?: string;
  suffix?: string;
  required?: boolean;
  helperText?: string;
  explanationLabel?: string;
  explanationPlaceholder?: string;
  whiteboardHeight?: number;
  tableConfig?: {
    columns: string[];
    rows: string[]; // Row labels
    rowHeader?: string;
  };
}

export interface WhiteboardSceneData {
  elements: unknown[];
  appState?: Record<string, unknown>;
  files?: Record<string, unknown>;
}

export interface WhiteboardAnswer {
  scene: WhiteboardSceneData | null;
  explanation: string;
}

export interface LabSection {
  id: string;
  title: string;
  description?: string;
  fields: LabField[];
  isSharedData?: boolean; // If true, data entered here is visible to section
}

export interface Lab {
  id: string;
  title: string;
  sections: LabSection[];
}

export interface Submission {
  labId: string;
  studentId: string;
  studentName: string;
  section: string;
  answers: Record<string, unknown>; // fieldId -> value
  status: 'draft' | 'submitted' | 'graded';
  feedback?: string | null;
  score?: number;
  totalScore?: number | null;
  maxScore?: number | null;
  attemptCount?: number;
  canvasFileId?: string | null;
  canvasFolderId?: string | null;
  sectionGrades?: SubmissionSectionGrade[];
}
