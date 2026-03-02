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
  { id: 's1', username: 'student1', name: 'Alice Student', role: 'student', section: 'A', groupId: 1, ociId: 'ocid.user.mock.1' },
  { id: 's2', username: 'student2', name: 'Bob Peer', role: 'student', section: 'A', groupId: 1, ociId: 'ocid.user.mock.2' },
  { id: 's3', username: 'student3', name: 'Charlie Other', role: 'student', section: 'B', groupId: 2 },
  { id: 't1', username: 'ta1', name: 'Tom TA', role: 'ta', assignedSections: ['A'] },
  { id: 'p1', username: 'prof', name: 'Dr. Professor', role: 'professor' },
];

const LINEAR_MOTION_LAB: Lab = {
  id: 'lab-02',
  title: 'Lab 2: Linear Motion',
  sections: [
    {
      id: 'sec-objective',
      title: 'Objective',
      description: 'Define the purpose and scope of the experiment.',
      fields: [
        { id: 'obj_concepts', label: 'What physics concepts/theory/laws were investigated in this lab? What physical quantities were measured?', type: 'textarea', required: true }
      ]
    },
    {
      id: 'sec-exp1',
      title: 'Experiment 1: Constant Velocity',
      description: 'Data and Analysis for Constant Velocity Motion',
      fields: [
        { 
          id: 'exp1_table1', 
          label: 'Table 1: Motion Data', 
          type: 'table',
          tableConfig: {
            columns: ['Slope of x(t)', 'y-intercept of x(t)', 'Mean Value of v(t)'],
            rows: ['Towards the Sensor', 'Away from Sensor'],
            rowHeader: 'Direction of Motion'
          }
        },
        { id: 'exp1_analysis_slope', label: 'Show that the value of the slope from the x(t) graph correlates with the mean velocity from the v(t) graph.', type: 'textarea' },
        { id: 'exp1_eq_motion_towards', label: 'Write the equation of motion x(t) algebraically and numerically (Towards Sensor).', type: 'textarea' },
        { id: 'exp1_eq_motion_away', label: 'Write the equation of motion x(t) algebraically and numerically (Away from Sensor).', type: 'textarea' }
      ]
    },
    {
      id: 'sec-exp2',
      title: 'Experiment 2: Constant Acceleration',
      description: 'Data and Analysis for Constant Acceleration',
      fields: [
        { 
          id: 'exp2_table2', 
          label: 'Table 2: Position vs Time x(t)', 
          type: 'table', 
          tableConfig: {
            columns: ['A ± ΔA', 'B ± ΔB', 'C ± ΔC'],
            rows: ['Towards the Sensor', 'Away from Sensor'],
            rowHeader: 'Direction of Motion'
          }
        },
        { 
          id: 'exp2_table3', 
          label: 'Table 3: Velocity vs Time v(t)', 
          type: 'table',
          tableConfig: {
             columns: ['Slope of v(t)', 'y-intercept of v(t)'],
             rows: ['Towards the Sensor', 'Away from Sensor'],
             rowHeader: 'Direction of Motion'
          }
        },
        { id: 'exp2_analysis_A', label: 'Show that the coefficient of fit "A" is equal to half the acceleration (a = 2A).', type: 'textarea' }
      ]
    },
    {
      id: 'sec-exp3',
      title: 'Experiment 3: Free Fall',
      description: 'Data and Analysis for Free Fall Motion',
      fields: [
        { 
          id: 'exp3_table_trials', 
          label: 'Table 4: Free Fall Trials', 
          type: 'table',
          tableConfig: {
             columns: ['Slope of v(t)'],
             rows: ['1', '2', '3', '4', '5'],
             rowHeader: 'Trial #'
          }
        },
        { id: 'exp3_g_mean', label: 'Mean Value of "g"', type: 'number', suffix: 'm/s²' },
        { id: 'exp3_g_std_dev', label: 'Standard Deviation of "g"', type: 'number', suffix: 'm/s²' },
        { id: 'exp3_eq_motion_freefall', label: 'Write the equation of motion for free fall (algebraically and numerically).', type: 'textarea' },
        { id: 'exp3_eq_velocity_freefall', label: 'Write the equation for v(t) (algebraically and numerically).', type: 'textarea' },
        { id: 'exp3_g_uncertainty_calc', label: 'Calculate the uncertainty in your value for "g" (Δg).', type: 'textarea' },
        { id: 'exp3_g_percent_diff', label: 'What is the percent discrepancy between your value for "g" and its accepted value?', type: 'number', suffix: '%' }
      ]
    },
    {
      id: 'sec-results',
      title: 'Results',
      description: 'Summary of findings.',
      fields: [
        { id: 'results_classify', label: 'Classify the types of motion as either constant velocity or constant acceleration.', type: 'textarea' },
        { 
          id: 'results_summary_table', 
          label: 'Report all equations of motion for experiments 1-3', 
          type: 'table',
          tableConfig: {
            columns: ['Type of Motion', 'x(t)', 'v(t)'],
            rows: ['Experiment 1', 'Experiment 2', 'Experiment 3']
          }
        },
        { 
          id: 'results_final_g_table', 
          label: 'Reporting the value of "g" and its uncertainty', 
          type: 'table',
          tableConfig: {
            columns: ['g ± Δg', '% discrepancy'],
            rows: ['Gravitational Acceleration (m/s²)']
          }
        }
      ]
    }
  ]
};

const MEASUREMENT_LAB: Lab = {
  id: 'lab-01',
  title: 'Lab 1: Measurements of a Table',
  sections: [
    {
      id: 'sec-objective',
      title: 'Objective',
      description: '',
      fields: [
        { id: 'instr_objective', label: 'State below: What physics concepts/theory/laws are being investigated in this lab? Answer in two to three sentences; no detailed explanation on the procedure is needed.', type: 'content' },
        { id: 'obj_concepts', label: 'Objective Statement', type: 'textarea', required: true }
      ]
    },
    {
      id: 'sec-part1',
      title: 'Experimental Data and Data Analysis: Part 1',
      description: 'Wooden Stick Method (A_est)',
      fields: [
        { id: 'instr_p1_table1', label: 'Record the estimated mean values and standard deviations you found in your experiment using the wooden sticks.', type: 'content' },
        { 
          id: 'data_wooden', 
          label: 'Wooden Sticks Data', 
          type: 'table',
          tableConfig: {
            columns: ['Mean Value (cm)', 'Standard Deviation (cm)', '# of Measurements (N)'],
            rows: ['Length', 'Width'],
            rowHeader: 'Dimension'
          }
        },
        { id: 'instr_p1_table2', label: 'Record the number of measurements within 1 and 2 standard deviations from the mean for both length and width.', type: 'content' },
        { 
          id: 'data_std_dist', 
          label: 'Measurements within Standard Deviations', 
          type: 'table',
          tableConfig: {
            columns: ['% within ±1σ', '% within ±2σ'],
            rows: ['Length', 'Width'],
            rowHeader: 'Dimension'
          }
        },
        { id: 'instr_calc_percent', label: 'Calculate the percentage of the experimental data within one standard deviation and within 2 standard deviations from the mean. Show your calculations below:', type: 'content' },
        { id: 'calc_percent_sigma', label: 'Percentage Calculations', type: 'textarea' },
        
        { id: 'instr_calc_uncertainty', label: 'Using the formula for the standard deviation of the mean (σ_x_bar = σ_x / √N), find the uncertainty in the length and width of the table from your wooden stick method data set. Show your calculations below:', type: 'content' },
        { id: 'calc_uncertainty_wooden', label: 'Uncertainty Calculations', type: 'textarea' },
        
        { id: 'instr_area_est', label: 'Multiply the mean values of the length and width from the wooden stick data to find your estimated area for the table:', type: 'content' },
        { id: 'area_est', label: 'Estimated Area (A_est)', type: 'text', suffix: 'cm²' }
      ]
    },
    {
      id: 'sec-part2',
      title: 'Part 2: More Exact Method (A_theor)',
      description: 'Meter Stick Method',
      fields: [
        { id: 'instr_p2_data', label: 'Record the measured mean values you found in your experiment using the meter stick. Record the uncertainty in the length and width for the meter stick measurements. Remember this uncertainty is determined based on the smallest readable increment on your measurement device. Watch out for units.', type: 'content' },
        { 
          id: 'data_meter', 
          label: 'Meter Stick Data', 
          type: 'table',
          tableConfig: {
            columns: ['Measured Value (cm)', 'Uncertainty/Error (cm)'],
            rows: ['Length', 'Width'],
            rowHeader: 'Dimension'
          }
        },
        { id: 'instr_area_calc', label: 'Multiply the measured values of the length and width from the meter stick data to find your calculated area for the table:', type: 'content' },
        { id: 'area_calc', label: 'Calculated Area (A_theor)', type: 'text', suffix: 'cm²' },
        
        { id: 'instr_error_prop', label: 'Now, using the rules of error propagation (Δx/x = √((Δl/l)² + (Δw/w)²)), find the uncertainty in both the estimated area and calculated area. Show your work below:', type: 'content' },
        { id: 'calc_error_prop', label: 'Error Propagation Work', type: 'textarea' }
      ]
    },
    {
      id: 'sec-results',
      title: 'Results',
      description: 'Report final values and conclusion.',
      fields: [
        { id: 'instr_results', label: 'Report your values for both the estimated area and calculated area with their uncertainties.', type: 'content' },
        { 
            id: 'results_table', 
            label: 'Final Results', 
            type: 'table', 
             tableConfig: {
                columns: ['Value', 'Uncertainty (±)'],
                rows: ['l_est', 'w_est', 'A_est', 'A_theor'],
                rowHeader: 'Quantity'
            }
        },
        { id: 'instr_discrepancy', label: 'Calculate the percent discrepancy between the meterstick area and the wooden stick estimated area of the table.\n%Discrepancy = |A_est - A_theor| / A_theor * 100%', type: 'content' },
        { id: 'percent_discrepancy', label: 'Percent Discrepancy', type: 'text', suffix: '%' },
        { id: 'relative_uncertainty', label: 'Relative Uncertainty (ΔA/A * 100%)', type: 'text', suffix: '%' },
        
        { id: 'instr_conclusion', label: 'Conclusion: Are the experimental data normally distributed? Do the estimated area agree with the theoretical value? Look at the overlap of their uncertainties if there is any. What does it mean for there to be overlap? Is this sufficient to say they agree? Or is there some amount of confidence with which you can then say they agree based on how much overlap there is? Can you state that the estimated area is an accurate measurement despite not using a precise instrument?', type: 'content' },
        { id: 'conclusion', label: 'Conclusion Answer', type: 'textarea' }
      ]
    }
  ]
};

const CONSERVATION_MOMENTUM_LAB: Lab = {
  id: 'lab-05',
  title: 'Lab 5: Conservation of Momentum',
  sections: [
    {
      id: 'sec-objective',
      title: 'Objective',
      description: 'Provide one or two sentences explaining the main objectives of the lab.',
      fields: [
        { id: 'obj_concepts', label: 'Objective Statement', type: 'textarea', required: true }
      ]
    },
    {
      id: 'sec-predictions',
      title: 'Predictions for Collisions',
      description: 'For each of the 4 collisions, describe the diagram pre and post collision. Show the directions of the initial and final velocities of both carts and identify the masses m1 and m2.',
      fields: [
        { id: 'pred_case1', label: 'Case 1: Inelastic Collision (m1 = m2) — Describe/sketch directions and magnitudes of velocities before and after collision', type: 'textarea', required: true },
        { id: 'pred_case2', label: 'Case 2: Inelastic Collision (m1 ≠ m2) — Describe/sketch directions and magnitudes of velocities before and after collision', type: 'textarea', required: true },
        { id: 'pred_case3', label: 'Case 3: Elastic Collision (m1 = m2) — Describe/sketch directions and magnitudes of velocities before and after collision', type: 'textarea', required: true },
        { id: 'pred_case4', label: 'Case 4: Elastic Collision (m1 ≠ m2) — Describe/sketch directions and magnitudes of velocities before and after collision', type: 'textarea', required: true }
      ]
    },
    {
      id: 'sec-data',
      title: 'Experimental Data',
      description: 'Record the measured masses and velocities for each collision.',
      fields: [
        {
          id: 'data_collision',
          label: 'Collision Data Table',
          type: 'table',
          tableConfig: {
            columns: ['m1 (kg)', 'm2 (kg)', 'v1i (m/s)', 'v2i (m/s)', 'v1f (m/s)', 'v2f (m/s)'],
            rows: ['1', '2', '3', '4'],
            rowHeader: 'Collision'
          }
        }
      ]
    },
    {
      id: 'sec-analysis',
      title: 'Data Analysis',
      description: 'Show your formulas and calculations.',
      fields: [
        { id: 'analysis_momentum', label: 'Momentum Calculations — Show formulas and calculations for p1i, p2i, p1f, p2f, pi, pf, and the relative percent change in total momentum for all 4 collisions.', type: 'textarea', required: true },
        { id: 'analysis_ke', label: 'Kinetic Energy Calculations — Show formulas and calculations for K1i, K2i, K1f, K2f, Ki, Kf, and the relative percent change in kinetic energy for all 4 collisions.', type: 'textarea', required: true }
      ]
    },
    {
      id: 'sec-results',
      title: 'Results',
      description: 'Fill in the table with the final results of your calculations.',
      fields: [
        {
          id: 'results_table',
          label: 'Results Summary Table',
          type: 'table',
          tableConfig: {
            columns: ['pi (kg·m/s)', 'pf (kg·m/s)', 'Δp/pi × 100 (%)', 'Ki (J)', 'Kf (J)', 'ΔK/Ki × 100 (%)'],
            rows: ['1', '2', '3', '4'],
            rowHeader: 'Collision'
          }
        },
        { id: 'conclusion', label: 'Conclusion — Based on your data, is momentum conserved in all collision types? When is kinetic energy conserved? Explain any discrepancies due to friction/air resistance.', type: 'textarea', required: true }
      ]
    }
  ]
};

const MOCK_LABS: Lab[] = [MEASUREMENT_LAB, LINEAR_MOTION_LAB, CONSERVATION_MOMENTUM_LAB];

// Helper to simulate DB delay
const delay = (ms: number) => new Promise(res => setTimeout(res, ms));

export class Store {
  static init() {
    if (typeof window === 'undefined') return;
    
    if (!localStorage.getItem(STORAGE_KEYS.USERS)) {
      localStorage.setItem(STORAGE_KEYS.USERS, JSON.stringify(MOCK_USERS));
    }
    // ALWAYS update labs for development to ensure schema changes are reflected
    localStorage.setItem(STORAGE_KEYS.LABS, JSON.stringify(MOCK_LABS));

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
