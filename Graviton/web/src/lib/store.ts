import { User, Lab, Submission, Role } from './types';

const STORAGE_KEYS = {
  USERS: 'graviton_users',
  LABS: 'graviton_labs',
  SUBMISSIONS: 'graviton_submissions',
  SHARED_DATA: 'graviton_shared_data', // { labId: { sectionId: { ... } } }
  CURRENT_USER: 'graviton_current_user',
};

// Initial Mock Data
const MOCK_USERS: User[] = [
  { id: 's1', username: 'student1', name: 'Alice Student', role: 'student', section: 'A' },
  { id: 's2', username: 'student2', name: 'Bob Peer', role: 'student', section: 'A' },
  { id: 's3', username: 'student3', name: 'Charlie Other', role: 'student', section: 'B' },
  { id: 't1', username: 'ta1', name: 'Tom TA', role: 'ta', assignedSections: ['A'] },
  { id: 'p1', username: 'prof', name: 'Dr. Professor', role: 'professor' },
];

const LINEAR_MOTION_LAB: Lab = {
  id: 'lab-02',
  title: 'Lab 2: Linear Motion',
  sections: [
    {
      id: 'sec-reaction',
      title: 'Activity 1: Reaction Time',
      description: 'Measure your reaction time using the ruler drop method.',
      fields: [
        { id: 'reaction_dist', label: 'Drop Distance (d)', type: 'number', suffix: 'm', required: true },
        { id: 'reaction_time', label: 'Calculated Time (t)', type: 'number', suffix: 's', required: true },
        { id: 'reaction_uncert', label: 'Uncertainty (Δt)', type: 'number', suffix: 's', required: true },
      ],
    },
    {
      id: 'sec-shared',
      title: 'Group Experimental Data',
      description: 'Enter data collected by your group. This is shared with your section.',
      isSharedData: true,
      fields: [
        { id: 'track_angle', label: 'Track Angle', type: 'number', suffix: 'degrees' },
        { id: 'cart_mass', label: 'Cart Mass', type: 'number', suffix: 'kg' },
        { id: 'avg_velocity', label: 'Average Velocity (Trial 1)', type: 'number', suffix: 'm/s' },
      ]
    },
    {
      id: 'sec-analysis',
      title: 'Analysis & Questions',
      description: 'Analyze your data and answer the following questions.',
      fields: [
        { id: 'g_calc', label: 'Calculated value for g', type: 'number', suffix: 'm/s²' },
        { id: 'g_percent_error', label: 'Percent Discrepancy', type: 'number', suffix: '%' },
        { id: 'motion_eq', label: 'Write the equation of motion numerically x(t)', type: 'text', placeholder: 'e.g., x(t) = 0.5t^2 + ...' },
        { id: 'conclusion', label: 'Conclusion', type: 'textarea', placeholder: 'Summarize your findings...' },
      ]
    }
  ]
};

const MOCK_LABS: Lab[] = [LINEAR_MOTION_LAB];

// Helper to simulate DB delay
const delay = (ms: number) => new Promise(res => setTimeout(res, ms));

export class Store {
  static init() {
    if (typeof window === 'undefined') return;
    
    if (!localStorage.getItem(STORAGE_KEYS.USERS)) {
      localStorage.setItem(STORAGE_KEYS.USERS, JSON.stringify(MOCK_USERS));
    }
    if (!localStorage.getItem(STORAGE_KEYS.LABS)) {
      localStorage.setItem(STORAGE_KEYS.LABS, JSON.stringify(MOCK_LABS));
    }
    if (!localStorage.getItem(STORAGE_KEYS.SUBMISSIONS)) {
      localStorage.setItem(STORAGE_KEYS.SUBMISSIONS, JSON.stringify([]));
    }
    if (!localStorage.getItem(STORAGE_KEYS.SHARED_DATA)) {
      localStorage.setItem(STORAGE_KEYS.SHARED_DATA, JSON.stringify({}));
    }
  }

  static getUsers(): User[] {
    if (typeof window === 'undefined') return MOCK_USERS;
    return JSON.parse(localStorage.getItem(STORAGE_KEYS.USERS) || '[]');
  }

  static getLabs(): Lab[] {
    if (typeof window === 'undefined') return MOCK_LABS;
    return JSON.parse(localStorage.getItem(STORAGE_KEYS.LABS) || '[]');
  }

  static getLab(id: string): Lab | undefined {
    return this.getLabs().find(l => l.id === id);
  }

  static getCurrentUser(): User | null {
    if (typeof window === 'undefined') return null;
    const stored = localStorage.getItem(STORAGE_KEYS.CURRENT_USER);
    return stored ? JSON.parse(stored) : null;
  }

  static async login(username: string): Promise<User | null> {
    await delay(500);
    const users = this.getUsers();
    const user = users.find(u => u.username === username);
    if (user) {
      localStorage.setItem(STORAGE_KEYS.CURRENT_USER, JSON.stringify(user));
      return user;
    }
    return null;
  }

  static logout() {
    localStorage.removeItem(STORAGE_KEYS.CURRENT_USER);
  }

  static getSubmissions(userId?: string): Submission[] {
    if (typeof window === 'undefined') return [];
    const all = JSON.parse(localStorage.getItem(STORAGE_KEYS.SUBMISSIONS) || '[]') as Submission[];
    if (userId) {
      return all.filter(s => s.studentId === userId);
    }
    return all;
  }

  static getSubmission(labId: string, studentId: string): Submission | undefined {
    const all = this.getSubmissions();
    return all.find(s => s.labId === labId && s.studentId === studentId);
  }

  static async saveSubmission(submission: Submission) {
    await delay(300);
    const all = this.getSubmissions();
    const idx = all.findIndex(s => s.labId === submission.labId && s.studentId === submission.studentId);
    
    if (idx >= 0) {
      all[idx] = submission;
    } else {
      all.push(submission);
    }
    
    localStorage.setItem(STORAGE_KEYS.SUBMISSIONS, JSON.stringify(all));
  }

  // Experimental Shared Data Logic
  static getSharedData(labId: string, section: string) {
    if (typeof window === 'undefined') return {};
    const all = JSON.parse(localStorage.getItem(STORAGE_KEYS.SHARED_DATA) || '{}');
    return all[labId]?.[section] || {};
  }

  static async updateSharedData(labId: string, section: string, data: any) {
    // await delay(200); // Intentionally fast
    const all = JSON.parse(localStorage.getItem(STORAGE_KEYS.SHARED_DATA) || '{}');
    
    if (!all[labId]) all[labId] = {};
    if (!all[labId][section]) all[labId][section] = {};
    
    all[labId][section] = { ...all[labId][section], ...data };
    localStorage.setItem(STORAGE_KEYS.SHARED_DATA, JSON.stringify(all));
  }
}
