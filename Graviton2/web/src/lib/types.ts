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

export interface LabField {
  id: string;
  label: string;
  type: 'number' | 'text' | 'textarea' | 'equation' | 'table' | 'content';
  placeholder?: string;
  suffix?: string;
  required?: boolean;
  tableConfig?: {
    columns: string[];
    rows: string[]; // Row labels
    rowHeader?: string;
  };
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
  answers: Record<string, any>; // fieldId -> value
  status: 'draft' | 'submitted' | 'graded';
  feedback?: string;
  score?: number;
}
