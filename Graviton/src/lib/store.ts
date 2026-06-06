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
  { id: 's1', username: 'student1', name: 'Demo Student 1', role: 'student', section: 'A', groupId: 1 },
  { id: 's2', username: 'student2', name: 'Demo Student 2', role: 'student', section: 'A', groupId: 1 },
  { id: 's3', username: 'student3', name: 'Demo Student 3', role: 'student', section: 'B', groupId: 2 },
  { id: 't1', username: 'ta1', name: 'Demo TA', role: 'ta', assignedSections: ['A'] },
  { id: 'p1', username: 'prof', name: 'Demo Professor', role: 'professor' },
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
        {
          id: 'pred_case1',
          label: 'Case 1: Inelastic Collision (m1 = m2) — Describe/sketch directions and magnitudes of velocities before and after collision',
          type: 'whiteboard',
          required: true,
          helperText: 'Draw your predicted collision diagram with carts, arrows, directions, masses, and velocity changes. Then explain your thought process below.',
          explanationLabel: 'Explain your reasoning for Case 1',
          explanationPlaceholder: 'Explain how you expect the carts to move before and after the collision, and why.',
          whiteboardHeight: 340
        },
        {
          id: 'pred_case2',
          label: 'Case 2: Inelastic Collision (m1 ≠ m2) — Describe/sketch directions and magnitudes of velocities before and after collision',
          type: 'whiteboard',
          required: true,
          helperText: 'Draw your predicted collision diagram with carts, arrows, directions, masses, and velocity changes. Then explain your thought process below.',
          explanationLabel: 'Explain your reasoning for Case 2',
          explanationPlaceholder: 'Explain how the mass difference affects your predicted motion before and after the collision.',
          whiteboardHeight: 340
        },
        {
          id: 'pred_case3',
          label: 'Case 3: Elastic Collision (m1 = m2) — Describe/sketch directions and magnitudes of velocities before and after collision',
          type: 'whiteboard',
          required: true,
          helperText: 'Draw your predicted collision diagram with carts, arrows, directions, masses, and velocity changes. Then explain your thought process below.',
          explanationLabel: 'Explain your reasoning for Case 3',
          explanationPlaceholder: 'Explain how you expect an elastic collision between equal masses to behave.',
          whiteboardHeight: 340
        },
        {
          id: 'pred_case4',
          label: 'Case 4: Elastic Collision (m1 ≠ m2) — Describe/sketch directions and magnitudes of velocities before and after collision',
          type: 'whiteboard',
          required: true,
          helperText: 'Draw your predicted collision diagram with carts, arrows, directions, masses, and velocity changes. Then explain your thought process below.',
          explanationLabel: 'Explain your reasoning for Case 4',
          explanationPlaceholder: 'Explain how the different masses affect your elastic-collision prediction.',
          whiteboardHeight: 340
        }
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

const PENDULUM_LAB: Lab = {
  id: 'lab-06',
  title: 'Lab 6: The Pendulum',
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
      title: 'Predictions',
      description: 'Describe the behavior you expect from each graph. Label your axes.',
      fields: [
        {
          id: 'pred_t_vs_mass',
          label: 'Predicted behavior of Period (T) vs Mass graph — Describe the expected shape and trend.',
          type: 'whiteboard',
          required: true,
          helperText: 'Sketch the graph, label the axes, and show the trend you expect. Then explain the reasoning behind your prediction.',
          explanationLabel: 'Explain your reasoning for T vs Mass',
          explanationPlaceholder: 'Explain what trend you expect and why the period should or should not depend on mass.',
          whiteboardHeight: 320
        },
        {
          id: 'pred_t_vs_amplitude',
          label: 'Predicted behavior of Period (T) vs Amplitude graph — Describe the expected shape and trend.',
          type: 'whiteboard',
          required: true,
          helperText: 'Sketch the graph, label the axes, and show the trend you expect. Then explain the reasoning behind your prediction.',
          explanationLabel: 'Explain your reasoning for T vs Amplitude',
          explanationPlaceholder: 'Explain how changing amplitude should affect the period and why.',
          whiteboardHeight: 320
        },
        {
          id: 'pred_t_vs_length',
          label: 'Predicted behavior of Period (T) vs Length graph — Describe the expected shape and trend.',
          type: 'whiteboard',
          required: true,
          helperText: 'Sketch the graph, label the axes, and show the trend you expect. Then explain the reasoning behind your prediction.',
          explanationLabel: 'Explain your reasoning for T vs Length',
          explanationPlaceholder: 'Explain how changing pendulum length should affect the period and why.',
          whiteboardHeight: 320
        },
        {
          id: 'pred_t2_vs_l',
          label: 'Predicted behavior of T² vs L graph — Describe the expected shape and trend.',
          type: 'whiteboard',
          required: true,
          helperText: 'Sketch the graph, label the axes, and show the trend you expect. Then explain the reasoning behind your prediction.',
          explanationLabel: 'Explain your reasoning for T² vs L',
          explanationPlaceholder: 'Explain what overall shape you expect for T² vs L and why.',
          whiteboardHeight: 320
        }
      ]
    },
    {
      id: 'sec-constants',
      title: 'Physical Constants',
      description: 'Search for and record the following constants with three significant figures.',
      fields: [
        { id: 'const_radius_earth', label: 'Radius of the Earth', type: 'text', suffix: 'm', required: true },
        { id: 'const_mass_earth', label: 'Mass of the Earth', type: 'text', suffix: 'kg', required: true },
        { id: 'const_G', label: 'Universal Gravitational Constant (G)', type: 'text', suffix: 'N·m²/kg²', required: true }
      ]
    },
    {
      id: 'sec-data',
      title: 'Experimental Data',
      description: 'Record results from the three pendulum experiments.',
      fields: [
        { id: 'instr_exp1', label: 'Experiment 1: Measure the period while varying mass only.', type: 'content' },
        {
          id: 'data_exp1',
          label: 'Experiment 1: Period vs Mass — Slope and Uncertainty',
          type: 'table',
          tableConfig: {
            columns: ['Slope', 'Uncertainty'],
            rows: ['Period vs Mass graph'],
            rowHeader: 'Graph'
          }
        },
        { id: 'instr_exp2', label: 'Experiment 2: Measure the period while varying amplitude only. Address results in your discussion.', type: 'content' },
        { id: 'instr_exp3', label: 'Experiment 3: Measure the period while varying length only.', type: 'content' },
        {
          id: 'data_exp3',
          label: 'Experiment 3: T² vs L — Slope and Uncertainty',
          type: 'table',
          tableConfig: {
            columns: ['Slope', 'Uncertainty'],
            rows: ['T² vs L graph'],
            rowHeader: 'Graph'
          }
        }
      ]
    },
    {
      id: 'sec-analysis',
      title: 'Data Analysis',
      description: 'Show calculations for gravitational acceleration and mass of the Earth.',
      fields: [
        { id: 'analysis_g', label: 'Use the slope and its uncertainty from your T² vs L graph to calculate g and its uncertainty. Show your work.', type: 'textarea', required: true },
        { id: 'analysis_g_discrepancy', label: 'Calculate the percent discrepancy between your experimental g and the accepted value of 9.81 m/s².', type: 'textarea', required: true },
        { id: 'analysis_mass_earth', label: 'Calculate the mass of the Earth using the pendulum equation and data from one trial in Experiment 3. Find the percent discrepancy with the accepted value.', type: 'textarea', required: true }
      ]
    },
    {
      id: 'sec-results',
      title: 'Results',
      description: 'Report final values with uncertainties and percent discrepancies.',
      fields: [
        {
          id: 'results_table',
          label: 'Results Summary',
          type: 'table',
          tableConfig: {
            columns: ['Value', 'Uncertainty', 'Percent Discrepancy (%)'],
            rows: ['Gravitational Acceleration (m/s²)', 'Mass of the Earth (kg)'],
            rowHeader: 'Quantity'
          }
        }
      ]
    },
    {
      id: 'sec-conclusion',
      title: 'Conclusion',
      description: 'State whether the objective of the lab has been achieved.',
      fields: [
        { id: 'conclusion', label: 'Has the objective of the lab been achieved or not? (Limit 2-3 sentences)', type: 'textarea', required: true }
      ]
    }
  ]
};

const SPRINGS_LAB: Lab = {
  id: 'lab-07',
  title: "Lab 7: Hooke's Law",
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
      title: 'Predictions',
      description: 'Describe the predicted force-displacement graphs for each experiment.',
      fields: [
        {
          id: 'pred_exp1',
          label: 'Experiment 1 (Individual Spring): Describe what you predict the force-displacement graph looks like. What does the slope represent?',
          type: 'whiteboard',
          required: true,
          helperText: 'Sketch the expected force-displacement graph, label the axes, and annotate what the slope means. Then explain your reasoning below.',
          explanationLabel: 'Explain your reasoning for Experiment 1',
          explanationPlaceholder: 'Explain the shape you expect and what physical quantity the slope represents.',
          whiteboardHeight: 320
        },
        {
          id: 'pred_exp2',
          label: 'Experiment 2 (Series & Parallel): Describe the predicted force-displacement graphs. How do the slopes differ from each other and from Experiment 1?',
          type: 'whiteboard',
          required: true,
          helperText: 'Sketch the expected series and parallel force-displacement graphs, label the axes, and compare the slopes. Then explain your reasoning below.',
          explanationLabel: 'Explain your reasoning for Experiment 2',
          explanationPlaceholder: 'Explain how the slopes should compare for series, parallel, and the individual spring.',
          whiteboardHeight: 320
        },
        {
          id: 'pred_exp3',
          label: 'Experiment 3 (Rubber Band): Describe your prediction of the force-displacement curve for a rubber band.',
          type: 'whiteboard',
          required: true,
          helperText: 'Sketch the expected rubber-band force-displacement curve, label the axes, and annotate any nonlinear regions. Then explain your reasoning below.',
          explanationLabel: 'Explain your reasoning for Experiment 3',
          explanationPlaceholder: 'Explain whether you expect the rubber band to behave linearly and why.',
          whiteboardHeight: 320
        }
      ]
    },
    {
      id: 'sec-data',
      title: 'Experimental Data',
      description: 'Record the slope and uncertainties of the force-displacement graphs.',
      fields: [
        {
          id: 'data_exp1',
          label: 'Experiment 1: Individual Spring',
          type: 'table',
          tableConfig: {
            columns: ['Slope (N/m)', 'Uncertainty (N/m)'],
            rows: ['Method 1', 'Method 2'],
            rowHeader: 'Method'
          }
        },
        {
          id: 'data_exp2',
          label: 'Experiment 2: Series and Parallel',
          type: 'table',
          tableConfig: {
            columns: ['Slope (N/m)', 'Uncertainty (N/m)'],
            rows: ['Series', 'Parallel'],
            rowHeader: 'Configuration'
          }
        }
      ]
    },
    {
      id: 'sec-analysis',
      title: 'Data Analysis',
      description: 'Show that the slope represents the spring constant and derive series/parallel expressions.',
      fields: [
        { id: 'analysis_slope', label: 'Experiment 1: Show that the slope of the force-displacement graph represents the spring constant.', type: 'textarea', required: true },
        { id: 'analysis_series_parallel', label: 'Experiment 2: Derive the expressions for how spring stiffness adds in both series and parallel configurations.', type: 'textarea', required: true }
      ]
    },
    {
      id: 'sec-results',
      title: 'Results',
      description: 'Report spring constant values with uncertainties.',
      fields: [
        {
          id: 'results_table',
          label: 'Spring Constants Summary',
          type: 'table',
          tableConfig: {
            columns: ['Stiffness (N/m)', 'Uncertainty (N/m)'],
            rows: ['Spring 1 Constant', 'Spring 2 Constant', 'Springs in Series', 'Springs in Parallel'],
            rowHeader: 'Configuration'
          }
        }
      ]
    },
    {
      id: 'sec-conclusion',
      title: 'Discussion and Conclusion',
      description: 'Comprehensive discussion following the structured prompts.',
      fields: [
        { id: 'conclusion_objective', label: 'Rephrase the objective in your own words. (Limit 2 sentences)', type: 'textarea', required: true },
        { id: 'conclusion_theory', label: "Give a brief explanation of elastic force, displacement, and Hooke's Law. (Limit 8-10 sentences)", type: 'textarea', required: true },
        { id: 'conclusion_procedure', label: 'Briefly describe the procedure of the experiment. (Limit 3-5 sentences)', type: 'textarea', required: true },
        { id: 'conclusion_results', label: "Summarize the major results. Does every elastic object obey Hooke's Law? Provide evidence from the rubber band experiment.", type: 'textarea', required: true },
        { id: 'conclusion_errors', label: 'What are the major sources of error? Discuss statistical and systematic. (Limit 3-5 sentences)', type: 'textarea', required: true },
        { id: 'conclusion_final', label: 'Conclude whether the objective was achieved. (Limit 2-3 sentences)', type: 'textarea', required: true }
      ]
    }
  ]
};

const ARCHIMEDES_LAB: Lab = {
  id: 'lab-08',
  title: "Lab 8: Archimedes' Principle",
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
      id: 'sec-data-part1',
      title: "Part 1: Archimedes' Principle Data",
      description: 'Record the mass of the empty catch can and data for each object. Use ρ_water = 1000 kg/m³ and g = 9.81 m/s².',
      fields: [
        { id: 'catch_can_mass', label: 'Mass of the empty catch can', type: 'text', suffix: 'kg', required: true },
        {
          id: 'data_part1',
          label: 'Part 1 Data Table',
          type: 'table',
          tableConfig: {
            columns: ['Mass (catch can + water) (kg)', 'Volume displaced water (m³)', 'Weight in air (N)', 'Apparent weight (N)'],
            rows: ['Rubber Stopper', 'Wood Cube'],
            rowHeader: 'Object'
          }
        }
      ]
    },
    {
      id: 'sec-data-part2',
      title: 'Part 2: Density of the Golf Ball',
      description: 'Record measurements with the golf ball.',
      fields: [
        {
          id: 'data_part2',
          label: 'Golf Ball Data',
          type: 'table',
          tableConfig: {
            columns: ['Mass (kg)', 'Weight in air (N)', 'Apparent weight (N)'],
            rows: ['Golf Ball'],
            rowHeader: 'Object'
          }
        }
      ]
    },
    {
      id: 'sec-data-part3',
      title: 'Part 3: What is the Mass?',
      description: 'Compare prediction vs. experimental mass for the submerged golf ball system.',
      fields: [
        {
          id: 'data_part3',
          label: 'Part 3 Data Table',
          type: 'table',
          tableConfig: {
            columns: ['Mass golf ball (kg)', 'Mass beaker + water (kg)', 'Predicted total mass (kg)', 'Experimental total mass (kg)'],
            rows: ['Golf Ball'],
            rowHeader: 'Object'
          }
        }
      ]
    },
    {
      id: 'sec-analysis',
      title: 'Data Analysis',
      description: 'Calculate buoyant forces, percent discrepancies, and densities.',
      fields: [
        { id: 'analysis_buoyancy', label: 'Using Part 1 data, calculate the buoyant force using equations (5), (8), and (9). Find the percent discrepancy between the values.', type: 'textarea', required: true },
        { id: 'analysis_density', label: 'Calculate the density of the golf ball (mass/volume). Find the percent discrepancy with the known density.', type: 'textarea', required: true },
        { id: 'analysis_balance', label: 'Show the calculation to explain the balance reading after fully immersing the golf ball into the 200 mL water (no overflow, not touching beaker floor).', type: 'textarea', required: true }
      ]
    },
    {
      id: 'sec-results',
      title: 'Results',
      description: 'Report final buoyancy and density results.',
      fields: [
        {
          id: 'results_buoyancy',
          label: 'Buoyancy Results',
          type: 'table',
          tableConfig: {
            columns: ['Fb Eq(5) (N)', 'Fb Eq(8) (N)', 'Fb Eq(9) (N)', '% Disc (5)&(8)', '% Disc (9)&(8)'],
            rows: ['Rubber Stopper', 'Wood Cube'],
            rowHeader: 'Object'
          }
        },
        {
          id: 'results_density',
          label: 'Density Results',
          type: 'table',
          tableConfig: {
            columns: ['Experimental density (kg/m³)', 'Theoretical density (kg/m³)', '% Discrepancy'],
            rows: ['Golf Ball'],
            rowHeader: 'Object'
          }
        }
      ]
    },
    {
      id: 'sec-conclusion',
      title: 'Discussion and Conclusion',
      description: 'Discuss your findings and conclude whether the objective was met.',
      fields: [
        { id: 'conclusion', label: 'Discussion and Conclusion — Discuss your results, sources of error, and whether the objective of the lab was achieved.', type: 'textarea', required: true }
      ]
    }
  ]
};

const WAVES_LAB: Lab = {
  id: 'lab-09',
  title: 'Lab 9: Waves on a String',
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
      title: 'Predictions',
      description: 'Write down your predictions for each part of the lab.',
      fields: [
        {
          id: 'pred_part1',
          label: 'Part 1 (Traveling Waves on Slinky): A transverse pulse will be launched at 20 ft and 30 ft. How do you think time and velocity will change as the slinky length increases?',
          type: 'whiteboard',
          required: true,
          helperText: 'Use the whiteboard to sketch the pulse motion or a comparison diagram for the two slinky lengths, then explain how time and velocity should change.',
          explanationLabel: 'Explain your reasoning for Part 1',
          explanationPlaceholder: 'Explain how changing the slinky length should affect pulse travel time and speed.',
          whiteboardHeight: 320
        },
        {
          id: 'pred_part2',
          label: 'Part 2 (Standing Waves on a String): How would you expect the frequency to change as the number of antinodes increases?',
          type: 'whiteboard',
          required: true,
          helperText: 'Sketch the standing-wave pattern or the frequency relationship you expect, then explain how frequency changes as antinodes increase.',
          explanationLabel: 'Explain your reasoning for Part 2',
          explanationPlaceholder: 'Explain the relationship you expect between frequency and the number of antinodes.',
          whiteboardHeight: 320
        },
        {
          id: 'pred_part3',
          label: 'Part 3 (Constant Wavelength): Describe the expected shape of the frequency vs √tension graph.',
          type: 'whiteboard',
          required: true,
          helperText: 'Sketch the expected frequency vs square-root-of-tension graph, label the axes, and annotate the trend. Then explain your reasoning below.',
          explanationLabel: 'Explain your reasoning for Part 3',
          explanationPlaceholder: 'Explain what graph shape you expect for frequency vs square root of tension and why.',
          whiteboardHeight: 320
        }
      ]
    },
    {
      id: 'sec-data',
      title: 'Experimental Data',
      description: 'Record data from all three parts of the experiment.',
      fields: [
        {
          id: 'data_slinky',
          label: 'Part 1: Slinky Data',
          type: 'table',
          tableConfig: {
            columns: ['Distance (m)', 'Mean time (s)', 'Std dev mean time (s)', 'Tension (N)'],
            rows: ['20 ft', '30 ft'],
            rowHeader: 'Slinky Length'
          }
        },
        {
          id: 'data_standing',
          label: 'Part 2: Constant Tension — Slope and uncertainty of f vs n graph',
          type: 'table',
          tableConfig: {
            columns: ['Slope (Hz)', 'Uncertainty (Hz)'],
            rows: ['f vs n graph'],
            rowHeader: 'Graph'
          }
        },
        {
          id: 'data_constant_wave',
          label: 'Part 3: Constant Wavelength — Slope and uncertainty of f vs √T graph',
          type: 'table',
          tableConfig: {
            columns: ['Slope (Hz/√N)', 'Uncertainty (Hz/√N)'],
            rows: ['f vs √T graph'],
            rowHeader: 'Graph'
          }
        }
      ]
    },
    {
      id: 'sec-analysis',
      title: 'Data Analysis',
      description: 'Calculate experimental and theoretical values, and percent discrepancies.',
      fields: [
        { id: 'analysis_slinky', label: 'Using Part 1 data, calculate experimental and theoretical pulse speeds for both slinky lengths. Find the percent discrepancy.', type: 'textarea', required: true },
        { id: 'analysis_standing', label: 'Using Part 2 data, calculate the experimental and theoretical transverse wave speed. Find the percent discrepancy.', type: 'textarea', required: true },
        { id: 'analysis_slope', label: 'Using Part 3 data, calculate the theoretical value of the slope. Find the percent discrepancy with the experimental slope.', type: 'textarea', required: true }
      ]
    },
    {
      id: 'sec-results',
      title: 'Results',
      description: 'Report final values in results tables.',
      fields: [
        {
          id: 'results_slinky',
          label: 'Slinky Results',
          type: 'table',
          tableConfig: {
            columns: ['Experimental Speed ± uncertainty (m/s)', 'Theoretical Speed (m/s)', '% Discrepancy'],
            rows: ['Slinky 20 ft', 'Slinky 30 ft'],
            rowHeader: 'Trial'
          }
        },
        {
          id: 'results_standing',
          label: 'Standing Waves (Constant Tension) Results',
          type: 'table',
          tableConfig: {
            columns: ['Experimental Speed ± uncertainty (m/s)', 'Theoretical Speed (m/s)', '% Discrepancy'],
            rows: ['Constant Tension'],
            rowHeader: 'Trial'
          }
        },
        {
          id: 'results_slope',
          label: 'Constant Wavelength Results',
          type: 'table',
          tableConfig: {
            columns: ['Experimental slope (Hz/√N)', 'Theoretical slope (Hz/√N)', '% Discrepancy'],
            rows: ['Constant Wavelength'],
            rowHeader: 'Trial'
          }
        }
      ]
    },
    {
      id: 'sec-conclusion',
      title: 'Discussion and Conclusion',
      description: 'Discuss your findings comprehensively.',
      fields: [
        { id: 'conclusion_objective', label: 'Rephrase the objective in your own words. (Limit 2 sentences)', type: 'textarea', required: true },
        { id: 'conclusion_theory', label: 'Give a brief explanation of standing waves concepts. (Limit 8-10 sentences)', type: 'textarea', required: true },
        { id: 'conclusion_procedure', label: 'Briefly describe the procedure. (Limit 3-5 sentences)', type: 'textarea', required: true },
        { id: 'conclusion_results', label: 'Summarize the major results. Do experimental values agree with theoretical values? Connect experimental results with theoretical concepts.', type: 'textarea', required: true },
        { id: 'conclusion_errors', label: 'Discuss all possible sources of error, statistical or systematic. (Limit 3-5 sentences)', type: 'textarea', required: true },
        { id: 'conclusion_final', label: 'Conclude whether the objective was achieved.', type: 'textarea', required: true }
      ]
    }
  ]
};

const SOUND_LAB: Lab = {
  id: 'lab-10',
  title: 'Lab 10: Speed of Sound',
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
      id: 'sec-data',
      title: 'Experimental Data',
      description: 'Record the room temperature, tuning fork frequencies, and peak-to-peak length measurements.',
      fields: [
        { id: 'room_temp', label: 'Room Temperature', type: 'text', suffix: '°C', required: true },
        { id: 'freq_a', label: 'Tuning Fork A Frequency', type: 'text', suffix: 'Hz', required: true },
        { id: 'freq_b', label: 'Tuning Fork B Frequency', type: 'text', suffix: 'Hz', required: true },
        {
          id: 'data_lengths',
          label: 'Length Between Peaks',
          type: 'table',
          tableConfig: {
            columns: ['Tuning Fork A (m)', 'Tuning Fork B (m)'],
            rows: ['L₀', 'L₂', 'L₃', 'L₄'],
            rowHeader: 'Measurement'
          }
        }
      ]
    },
    {
      id: 'sec-analysis',
      title: 'Data Analysis',
      description: 'Calculate wavelengths, speeds, uncertainties, and percent discrepancy.',
      fields: [
        { id: 'analysis_wavelength', label: 'Calculate the wavelength of the sound wave for both frequencies (λA, λB). Show your work.', type: 'textarea', required: true },
        { id: 'analysis_wavelength_unc', label: 'Calculate the uncertainty in your wavelength measurement (ΔλA, ΔλB). Hint: Use Δλ = 2(ΔL₀ + ΔL₁).', type: 'textarea', required: true },
        { id: 'analysis_speed', label: 'Calculate the experimental speed of sound (vA, vB). Show your work.', type: 'textarea', required: true },
        { id: 'analysis_speed_unc', label: 'Calculate the uncertainty in your speed measurement (ΔvA, ΔvB).', type: 'textarea', required: true },
        { id: 'analysis_avg_speed', label: 'Calculate the average experimental speed of sound (v_avg) and its uncertainty (Δv_avg). Hint: Δv_avg = (ΔvA + ΔvB)/2.', type: 'textarea', required: true },
        { id: 'analysis_discrepancy', label: 'Calculate the percent discrepancy compared to the known reference value.', type: 'textarea', required: true }
      ]
    },
    {
      id: 'sec-results',
      title: 'Results',
      description: 'Report final values.',
      fields: [
        {
          id: 'results_table',
          label: 'Speed of Sound Results',
          type: 'table',
          tableConfig: {
            columns: ['Experimental Speed (m/s)', 'Reference Speed (m/s)', '% Discrepancy'],
            rows: ['Speed of Sound'],
            rowHeader: 'Quantity'
          }
        }
      ]
    },
    {
      id: 'sec-conclusion',
      title: 'Discussion and Conclusion',
      description: 'Discuss your findings and conclude.',
      fields: [
        { id: 'conclusion_purpose', label: 'Begin with the purpose of the experiment. Briefly explain the theory/concept tested.', type: 'textarea', required: true },
        { id: 'conclusion_results', label: 'State the final experimental result. Explain how the results support the theoretical concept. Discuss the relationship between raw measurements and results.', type: 'textarea', required: true },
        { id: 'conclusion_errors', label: 'Explain the major sources of errors.', type: 'textarea', required: true },
        { id: 'conclusion_final', label: 'Conclude whether the objective of the lab was achieved.', type: 'textarea', required: true }
      ]
    }
  ]
};

const QUICK_GRADER_SMOKE_LAB: Lab = {
  id: 'lab-11',
  title: 'Lab 11: Quick Grader Smoke Test',
  sections: [
    {
      id: 'sec-summary',
      title: 'Observation Summary',
      description: 'Write a short summary of the main physical relationship the mock activity is meant to demonstrate.',
      fields: [
        {
          id: 'obs_summary',
          label: 'In two or three sentences, describe the relationship you observed and name one quantity that changed.',
          type: 'textarea',
          required: true,
        },
      ],
    },
    {
      id: 'sec-table',
      title: 'Measurement Check',
      description: 'Enter two paired measurements and note whether the difference stays consistent.',
      fields: [
        {
          id: 'measurement_table',
          label: 'Measurement Comparison Table',
          type: 'table',
          tableConfig: {
            columns: ['Reading A', 'Reading B', 'Difference'],
            rows: ['Trial 1', 'Trial 2'],
            rowHeader: 'Trial',
          },
        },
        {
          id: 'table_interpretation',
          label: 'What pattern do you see in the two trials?',
          type: 'textarea',
          required: true,
        },
      ],
    },
    {
      id: 'sec-diagram',
      title: 'Sketch and Explain',
      description: 'Draw a quick setup sketch and explain what the diagram is meant to show.',
      fields: [
        {
          id: 'setup_sketch',
          label: 'Sketch the setup and label the changing quantity.',
          type: 'whiteboard',
          required: true,
          helperText: 'A simple diagram is enough. Label the objects and add an arrow for the changing quantity.',
          explanationLabel: 'What does your sketch show?',
          explanationPlaceholder: 'Explain the key idea represented in your drawing.',
          whiteboardHeight: 280,
        },
      ],
    },
  ],
};

const MOCK_LABS: Lab[] = [QUICK_GRADER_SMOKE_LAB];

// Helper to simulate DB delay
const delay = (ms: number) => new Promise(res => setTimeout(res, ms));

export class Store {
  static init() {
    if (typeof window === 'undefined') return;
    
    localStorage.setItem(STORAGE_KEYS.USERS, JSON.stringify(MOCK_USERS));

    const currentUser = localStorage.getItem(STORAGE_KEYS.CURRENT_USER);
    if (currentUser) {
      try {
        const parsedCurrentUser = JSON.parse(currentUser) as User;
        const refreshedUser = MOCK_USERS.find((user) => user.username === parsedCurrentUser.username);
        if (refreshedUser) {
          localStorage.setItem(STORAGE_KEYS.CURRENT_USER, JSON.stringify(refreshedUser));
        }
      } catch {
        localStorage.removeItem(STORAGE_KEYS.CURRENT_USER);
      }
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

  static async updateSharedData(labId: string, section: string, data: Record<string, unknown>) {
    // await delay(200); // Intentionally fast
    const all = JSON.parse(localStorage.getItem(STORAGE_KEYS.SHARED_DATA) || '{}');
    
    if (!all[labId]) all[labId] = {};
    if (!all[labId][section]) all[labId][section] = {};
    
    all[labId][section] = { ...all[labId][section], ...data };
    localStorage.setItem(STORAGE_KEYS.SHARED_DATA, JSON.stringify(all));
  }
}
