'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import styles from './page.module.css';

export default function HowItWorks() {
  const router = useRouter();

  useEffect(() => {
    // Load and initialize Mermaid for diagram rendering
    const loadMermaid = async () => {
      // @ts-ignore
      const mermaid = (await import('mermaid')).default;
      
      mermaid.initialize({
        startOnLoad: true,
        theme: 'dark',
        themeVariables: {
          primaryColor: '#6e56cf',
          primaryTextColor: '#fff',
          primaryBorderColor: '#6e56cf',
          lineColor: '#2dd4bf',
          secondaryColor: '#2dd4bf',
          tertiaryColor: '#f59e0b',
          background: '#16181d',
          mainBkg: '#1e2128',
          secondBkg: '#16181d',
          tertiaryBkg: '#0d0e12',
          textColor: '#ffffff',
          fontSize: '14px',
          fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
        },
        flowchart: {
          curve: 'basis',
          useMaxWidth: true,
          htmlLabels: true
        }
      });
      
      // Render all mermaid diagrams
      mermaid.contentLoaded();
    };

    loadMermaid();
  }, []);

  return (
    <div className={styles.container}>
      <div className={styles.content}>
        {/* Header */}
        <header className={styles.header}>
          <h1 className={styles.title}>How Graviton2 Works</h1>
          <p className={styles.subtitle}>
            A comprehensive look at the architecture, Canvas LMS integration, and innovation behind
            the next-generation physics laboratory platform
          </p>
        </header>

        {/* Main Features Grid */}
        <div className={styles.sectionGrid}>
          {/* Authentication */}
          <div className={styles.featureCard}>
            <div className={styles.iconWrapper}>🔐</div>
            <h2 className={styles.featureTitle}>Canvas LMS Authentication</h2>
            <p className={styles.featureDescription}>
              Graviton2 leverages Canvas LMS OAuth 2.0 for seamless single sign-on, 
              integrating directly with your institution's existing Canvas deployment.
            </p>
            <ul className={styles.featureList}>
              <li>Single Sign-On (SSO) with Canvas credentials</li>
              <li>Role-based access control (Student, TA, Professor)</li>
              <li>Just-In-Time (JIT) user provisioning from Canvas enrollments</li>
              <li>Secure token-based session management</li>
              <li>Automatic role mapping from Canvas course roles</li>
            </ul>
          </div>

          {/* Student Management */}
          <div className={styles.featureCard}>
            <div className={styles.iconWrapper}>👥</div>
            <h2 className={styles.featureTitle}>Student Management</h2>
            <p className={styles.featureDescription}>
              Automatic user synchronization with Canvas enrollments ensures seamless role assignment 
              and section management without manual intervention.
            </p>
            <ul className={styles.featureList}>
              <li>Auto-sync users from Canvas course enrollments</li>
              <li>Automatic role mapping based on Canvas enrollment type</li>
              <li>Section and group assignment from Canvas</li>
              <li>Persistent user profiles in local database</li>
            </ul>
          </div>

          {/* Submission System */}
          <div className={styles.featureCard}>
            <div className={styles.iconWrapper}>📝</div>
            <h2 className={styles.featureTitle}>Canvas-Integrated Submission System</h2>
            <p className={styles.featureDescription}>
              Student submissions are automatically saved to Canvas course files, ensuring all work 
              is accessible through the familiar Canvas interface.
            </p>
            <ul className={styles.featureList}>
              <li>Local-first architecture with browser storage backup</li>
              <li>Automatic upload to Canvas course files</li>
              <li>JSON-based flexible answer storage</li>
              <li>Configurable attempt limits per worksheet</li>
              <li>Real-time save status indicators</li>
              <li>Organized folder structure: /Graviton_Submissions/student_id/lab_id/</li>
            </ul>
          </div>

          {/* Anti-Cheating */}
          <div className={styles.featureCard}>
            <div className={styles.iconWrapper}>🛡️</div>
            <h2 className={styles.featureTitle}>Academic Integrity Protection</h2>
            <p className={styles.featureDescription}>
              Multi-layered security measures prevent academic dishonesty while maintaining 
              a user-friendly experience.
            </p>
            <ul className={styles.featureList}>
              <li>Disabled right-click and context menu</li>
              <li>Prevented developer tools access (F12, Ctrl+Shift+I)</li>
              <li>Clipboard access can be enabled or disabled via environment settings</li>
              <li>View source prevention (Ctrl+U)</li>
              <li>Cross-platform keyboard shortcut blocking</li>
            </ul>
          </div>

          {/* Developer Flexibility */}
          <div className={styles.featureCard}>
            <div className={styles.iconWrapper}>⚙️</div>
            <h2 className={styles.featureTitle}>Developer-Friendly Framework</h2>
            <p className={styles.featureDescription}>
              Instructors can easily create custom worksheets using a flexible JSON-based 
              schema with multiple field types.
            </p>
            <ul className={styles.featureList}>
              <li>JSON structure definition for lab worksheets</li>
              <li>Multiple field types (textarea, number, table, etc.)</li>
              <li>Custom validation rules and required fields</li>
              <li>Section-based organization for clarity</li>
              <li>Easy-to-modify lab configurations</li>
            </ul>
          </div>

          {/* Database Architecture */}
          <div className={styles.featureCard}>
            <div className={styles.iconWrapper}>💾</div>
            <h2 className={styles.featureTitle}>Lightweight Data Architecture</h2>
            <p className={styles.featureDescription}>
              SQLite database provides efficient local storage with optional PostgreSQL 
              support for production deployments.
            </p>
            <ul className={styles.featureList}>
              <li>File-based SQLite for easy deployment</li>
              <li>ACID-compliant transactions</li>
              <li>Granular section-level grading storage</li>
              <li>Foreign key constraints for data integrity</li>
              <li>Efficient JSON storage with indexed queries</li>
              <li>PostgreSQL migration path for scalability</li>
            </ul>
          </div>

          {/* Analytics */}
          <div className={styles.featureCard}>
            <div className={styles.iconWrapper}>📊</div>
            <h2 className={styles.featureTitle}>Advanced Analytics Tracking</h2>
            <p className={styles.featureDescription}>
              Custom Data API tracks student performance, engagement, and attendance 
              with detailed analytics for instructors.
            </p>
            <ul className={styles.featureList}>
              <li>Attempt counting per lab per student</li>
              <li>Score tracking and best score calculation</li>
              <li>Time spent on worksheets</li>
              <li>Attendance records linked to labs</li>
              <li>Leaderboard generation for class statistics</li>
              <li>Instructor-only analytics dashboards</li>
            </ul>
          </div>
        </div>

        {/* System Architecture Flowchart */}
        <section className={styles.architectureSection}>
          <h2 className={styles.sectionTitle}>System Architecture Overview</h2>
          
          <div className={styles.highlightBox}>
            <p>
              <strong>Visual Flow:</strong> The diagram below illustrates the complete data flow 
              from student interaction (left) through Canvas LMS integration (center) to 
              local database storage (right).
            </p>
          </div>

          <div className={styles.flowDiagram}>
            <div className={styles.mermaidWrapper}>
              <div className="mermaid">{`
flowchart TB
    subgraph Client [🖥️ CLIENT SIDE]
        A["Student Opens Browser"] --> B["Login via Canvas OAuth"]
        B --> C["Access Lab Worksheet"]
        C --> D["Work on Questions"]
        D --> E["Auto-save to LocalStorage"]
        E --> F["Submit Answers"]
    end

    subgraph Canvas [📚 CANVAS LMS]
        G["Canvas OAuth Provider"] --> H["Authenticate and Get Role"]
        H --> I["Retrieve User Profile"]
        I --> J["Return to Graviton2"]
    end

    subgraph Backend [⚙️ GRAVITON2 BACKEND]
        K["JIT User Sync to SQLite"] --> L["Load Lab Structure"]
        L --> M["Store Submission to DB"]
        M --> N["Upload JSON to Canvas Files"]
        N --> O["Record Analytics"]
    end

    B -.->|OAuth 2.0| G
    J --> K
    C --> L
    F -.->|HTTP POST| M
    O --> P["Student Views Results"]
    P --> Client

    style Client fill:#1e2128,stroke:#6e56cf,stroke-width:2px,color:#fff
    style Canvas fill:#1e2128,stroke:#2dd4bf,stroke-width:2px,color:#fff
    style Backend fill:#1e2128,stroke:#f59e0b,stroke-width:2px,color:#fff
    style A fill:#16181d,stroke:#6e56cf,color:#fff
    style F fill:#16181d,stroke:#22c55e,color:#fff
    style N fill:#16181d,stroke:#2dd4bf,color:#fff
    style O fill:#16181d,stroke:#f59e0b,color:#fff
`}</div>
            </div>
          </div>

          <div className={styles.flowLegend}>
            <div className={styles.legendItem}>
              <span className={styles.legendDot} style={{background: '#6e56cf'}}></span>
              <span>Client-Side Operations</span>
            </div>
            <div className={styles.legendItem}>
              <span className={styles.legendDot} style={{background: '#2dd4bf'}}></span>
              <span>Canvas LMS Integration</span>
            </div>
            <div className={styles.legendItem}>
              <span className={styles.legendDot} style={{background: '#f59e0b'}}></span>
              <span>Backend Processing</span>
            </div>
          </div>
        </section>

        {/* Canvas Integration Details */}
        <section className={styles.architectureSection}>
          <h2 className={styles.sectionTitle}>Canvas Files Integration</h2>
          
          <div className={styles.highlightBox}>
            <p>
              <strong>Canvas Files API</strong> is used to store student submissions directly 
              in the Canvas course files, making them accessible to both students and instructors 
              through the Canvas interface.
            </p>
          </div>

          <div className={styles.timeline}>
            <div className={styles.timelineItem}>
              <span className={styles.stepNumber}>Step 1</span>
              <h3 className={styles.stepTitle}>Student Submits Response</h3>
              <p className={styles.stepDescription}>
                When a student submits their worksheet, the submission data (including answers 
                and metadata) is stored in the local SQLite database with status "submitted".
              </p>
            </div>

            <div className={styles.timelineItem}>
              <span className={styles.stepNumber}>Step 2</span>
              <h3 className={styles.stepTitle}>Create Canvas Folder Structure</h3>
              <p className={styles.stepDescription}>
                Graviton2 automatically creates a folder structure in Canvas: 
                <code>/Graviton_Submissions/student_&#123;id&#125;/lab_&#123;id&#125;/</code>
                This ensures submissions are organized and private to each student.
              </p>
            </div>

            <div className={styles.timelineItem}>
              <span className={styles.stepNumber}>Step 3</span>
              <h3 className={styles.stepTitle}>Upload JSON to Canvas</h3>
              <p className={styles.stepDescription}>
                The submission is converted to JSON and uploaded to the student's Canvas folder
                with a timestamped filename like <code>submission_2026-01-08T15-30-00.json</code>
              </p>
            </div>

            <div className={styles.timelineItem}>
              <span className={styles.stepNumber}>Step 4</span>
              <h3 className={styles.stepTitle}>Record Analytics</h3>
              <p className={styles.stepDescription}>
                Analytics are recorded including attempt number, time spent, and scores.
                This data is available through the Custom Data API for instructor dashboards.
              </p>
            </div>

            <div className={styles.timelineItem}>
              <span className={styles.stepNumber}>Step 5</span>
              <h3 className={styles.stepTitle}>Accessible in Canvas</h3>
              <p className={styles.stepDescription}>
                Students can view their submissions in Canvas Files, and instructors have access
                to all student submissions for review and grading.
              </p>
            </div>
          </div>

          <div className={styles.techStack}>
            <span className={styles.techItem}>Canvas OAuth 2.0</span>
            <span className={styles.techItem}>Canvas Files API</span>
            <span className={styles.techItem}>Canvas Enrollments API</span>
            <span className={styles.techItem}>Custom Data API</span>
            <span className={styles.techItem}>SQLite Database</span>
          </div>
        </section>

        {/* Complete Data Flow */}
        <section className={styles.architectureSection}>
          <h2 className={styles.sectionTitle}>Complete Data Flow</h2>
          
          <div className={styles.timeline}>
            <div className={styles.timelineItem}>
              <span className={styles.stepNumber}>Authentication</span>
              <h3 className={styles.stepTitle}>Student Logs In via Canvas</h3>
              <p className={styles.stepDescription}>
                User authenticates through Canvas OAuth. Their profile is synced to 
                the local database with role and section information based on Canvas enrollment.
              </p>
            </div>

            <div className={styles.timelineItem}>
              <span className={styles.stepNumber}>Access Lab</span>
              <h3 className={styles.stepTitle}>Load Lab Structure from Database</h3>
              <p className={styles.stepDescription}>
                The lab configuration (stored as JSON in the <code>labs</code> table) is retrieved 
                and rendered dynamically with appropriate fields and validation rules.
              </p>
            </div>

            <div className={styles.timelineItem}>
              <span className={styles.stepNumber}>Work</span>
              <h3 className={styles.stepTitle}>Student Completes Worksheet</h3>
              <p className={styles.stepDescription}>
                As the student works, answers are auto-saved locally every few seconds. Academic 
                integrity measures prevent cheating while allowing genuine research.
              </p>
            </div>

            <div className={styles.timelineItem}>
              <span className={styles.stepNumber}>Submit</span>
              <h3 className={styles.stepTitle}>Submit to Database and Canvas</h3>
              <p className={styles.stepDescription}>
                Final submission is sent to <code>/api/grade/submit</code>, validated, stored 
                in SQLite, and uploaded to Canvas Files. Attempt count is incremented.
              </p>
            </div>

            <div className={styles.timelineItem}>
              <span className={styles.stepNumber}>Analytics</span>
              <h3 className={styles.stepTitle}>Track Performance Metrics</h3>
              <p className={styles.stepDescription}>
                Custom Data API records attempt count, time spent, and scores for each submission.
                Instructors can access aggregated statistics and leaderboards.
              </p>
            </div>

            <div className={styles.timelineItem}>
              <span className={styles.stepNumber}>Review</span>
              <h3 className={styles.stepTitle}>Access Through Canvas or Graviton2</h3>
              <p className={styles.stepDescription}>
                Students and instructors can access submissions through Canvas Files or the
                Graviton2 interface. If attempts remain, students can revise and resubmit.
              </p>
            </div>
          </div>
        </section>

        {/* Key Highlights */}
        <section className={styles.architectureSection}>
          <h2 className={styles.sectionTitle}>Key Technical Highlights</h2>
          
          <div className={styles.sectionGrid}>
            <div className={styles.featureCard}>
              <h3 className={styles.featureTitle}>🔄 Dual Storage Strategy</h3>
              <p className={styles.featureDescription}>
                Submissions are stored in both SQLite (fast local queries) and Canvas Files 
                (institutional backup and accessibility), ensuring data availability.
              </p>
            </div>

            <div className={styles.featureCard}>
              <h3 className={styles.featureTitle}>📊 JSON Schema Flexibility</h3>
              <p className={styles.featureDescription}>
                Labs are defined via flexible JSON structures supporting tables, textareas, 
                number inputs, and custom validation—no code changes needed for new labs.
              </p>
            </div>

            <div className={styles.featureCard}>
              <h3 className={styles.featureTitle}>🔗 Canvas API Integration</h3>
              <p className={styles.featureDescription}>
                Efficient use of Canvas APIs for authentication, file storage, and enrollment
                synchronization without overwhelming the Canvas server.
              </p>
            </div>

            <div className={styles.featureCard}>
              <h3 className={styles.featureTitle}>🎨 Modern UX with Next.js</h3>
              <p className={styles.featureDescription}>
                Server-side rendering, API routes, and React components provide a fast, 
                responsive user experience with automatic code splitting.
              </p>
            </div>

            <div className={styles.featureCard}>
              <h3 className={styles.featureTitle}>🔐 Role-Based Access Control</h3>
              <p className={styles.featureDescription}>
                Fine-grained access control ensures students can only view/edit their own 
                submissions while TAs and professors have appropriate oversight.
              </p>
            </div>

            <div className={styles.featureCard}>
              <h3 className={styles.featureTitle}>📱 Responsive Design</h3>
              <p className={styles.featureDescription}>
                Mobile-first CSS with glassmorphism and modern animations ensures the platform 
                works beautifully on all devices from phones to desktops.
              </p>
            </div>
          </div>
        </section>

        {/* Tech Stack Summary */}
        <section className={styles.architectureSection}>
          <h2 className={styles.sectionTitle}>Technology Stack</h2>
          
          <div className={styles.techStack}>
            <span className={styles.techItem}>Next.js 16</span>
            <span className={styles.techItem}>React 19</span>
            <span className={styles.techItem}>TypeScript</span>
            <span className={styles.techItem}>SQLite / PostgreSQL</span>
            <span className={styles.techItem}>Canvas LMS OAuth</span>
            <span className={styles.techItem}>Canvas Files API</span>
            <span className={styles.techItem}>NextAuth.js</span>
            <span className={styles.techItem}>OAuth 2.0 / OIDC</span>
            <span className={styles.techItem}>Axios HTTP Client</span>
            <span className={styles.techItem}>CSS Modules</span>
            <span className={styles.techItem}>Custom Data API</span>
          </div>
        </section>

        {/* Back Button */}
        <button onClick={() => router.push('/')} className={styles.backButton}>
          ← Back to Home
        </button>
      </div>
    </div>
  );
}
