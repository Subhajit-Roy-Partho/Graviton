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
          <h1 className={styles.title}>How Graviton Works</h1>
          <p className={styles.subtitle}>
            A comprehensive look at the architecture, security, and innovation behind
            the next-generation physics laboratory platform
          </p>
        </header>

        {/* Main Features Grid */}
        <div className={styles.sectionGrid}>
          {/* Authentication */}
          <div className={styles.featureCard}>
            <div className={styles.iconWrapper}>🔐</div>
            <h2 className={styles.featureTitle}>Oracle Cloud Authentication</h2>
            <p className={styles.featureDescription}>
              Graviton leverages Oracle Cloud Infrastructure (OCI) Identity and Access Management 
              for enterprise-grade authentication via OAuth 2.0 and OpenID Connect.
            </p>
            <ul className={styles.featureList}>
              <li>Single Sign-On (SSO) integration with institutional credentials</li>
              <li>Role-based access control (Student, TA, Professor)</li>
              <li>Just-In-Time (JIT) user provisioning to local database</li>
              <li>Secure token-based session management</li>
              <li>Federated logout with OCI</li>
            </ul>
          </div>

          {/* Student Management */}
          <div className={styles.featureCard}>
            <div className={styles.iconWrapper}>👥</div>
            <h2 className={styles.featureTitle}>Student Management</h2>
            <p className={styles.featureDescription}>
              Automatic user synchronization with OCI groups ensures seamless role assignment 
              and section management without manual intervention.
            </p>
            <ul className={styles.featureList}>
              <li>Auto-sync users from OCI Identity domains</li>
              <li>Group-based role mapping (Graviton-Students, Graviton-TAs, Graviton-Professors)</li>
              <li>Section and group assignment for collaboration</li>
              <li>Persistent user profiles in Oracle Database</li>
            </ul>
          </div>

          {/* Submission System */}
          <div className={styles.featureCard}>
            <div className={styles.iconWrapper}>📝</div>
            <h2 className={styles.featureTitle}>Smart Submission System</h2>
            <p className={styles.featureDescription}>
              Dual-layer data persistence ensures no student work is ever lost, with automatic 
              local backup and cloud synchronization.
            </p>
            <ul className={styles.featureList}>
              <li>Local-first architecture with browser storage backup</li>
              <li>Automatic sync to Oracle Autonomous Database</li>
              <li>JSON-based flexible answer storage</li>
              <li>Configurable attempt limits per worksheet</li>
              <li>Real-time save status indicators</li>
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
              <li>Blocked copy-paste operations with user alerts</li>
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
            <h2 className={styles.featureTitle}>Robust Data Architecture</h2>
            <p className={styles.featureDescription}>
              Oracle Autonomous Transaction Processing (ATP) provides enterprise-grade 
              data management with automatic optimization.
            </p>
            <ul className={styles.featureList}>
              <li>Automatic scaling and performance tuning</li>
              <li>ACID-compliant transactions</li>
              <li>Granular section-level grading storage</li>
              <li>Foreign key constraints for data integrity</li>
              <li>Efficient JSON storage with CLOB fields</li>
            </ul>
          </div>
        </div>

        {/* System Architecture Flowchart */}
        <section className={styles.architectureSection}>
          <h2 className={styles.sectionTitle}>System Architecture Overview</h2>
          
          <div className={styles.highlightBox}>
            <p>
              <strong>Visual Flow:</strong> The diagram below illustrates the complete data flow 
              from student interaction (left) through Oracle Cloud infrastructure (center) to 
              AI-powered grading (right).
            </p>
          </div>

          <div className={styles.flowDiagram}>
            <div className={styles.mermaidWrapper}>
              <div className="mermaid">{`
flowchart TB
    subgraph Client [🖥️ CLIENT SIDE]
        A["Student Opens Browser"] --> B["Login via OCI OAuth"]
        B --> C["Access Lab Worksheet"]
        C --> D["Work on Questions"]
        D --> E["Auto-save to LocalStorage"]
        E --> F["Submit Answers"]
    end

    subgraph Oracle [☁️ ORACLE CLOUD]
        G["OCI Identity Provider"] --> H["Authenticate and Get Role"]
        H --> I["JIT User Sync to DB"]
        I --> J["Load Lab Structure"]
        J --> K["Store Submission"]
        K --> L["Cloud Function Trigger"]
    end

    subgraph AI [🤖 AI GRADING ENGINE]
        M["Retrieve Submission Data"] --> N["Load NanoGPT Model"]
        N --> O["Analyze Physics Response"]
        O --> P["Generate Scores and Feedback"]
        P --> Q["Write to submission_sections"]
    end

    B -.->|OAuth 2.0| G
    C --> J
    F -.->|HTTP POST| K
    L -.->|Event Trigger| M
    Q -.->|Update Status| R["Student Views Results"]
    R --> Client

    style Client fill:#1e2128,stroke:#6e56cf,stroke-width:2px,color:#fff
    style Oracle fill:#1e2128,stroke:#2dd4bf,stroke-width:2px,color:#fff
    style AI fill:#1e2128,stroke:#f59e0b,stroke-width:2px,color:#fff
    style A fill:#16181d,stroke:#6e56cf,color:#fff
    style F fill:#16181d,stroke:#22c55e,color:#fff
    style L fill:#16181d,stroke:#2dd4bf,color:#fff
    style P fill:#16181d,stroke:#f59e0b,color:#fff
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
              <span>Oracle Cloud Infrastructure</span>
            </div>
            <div className={styles.legendItem}>
              <span className={styles.legendDot} style={{background: '#f59e0b'}}></span>
              <span>AI/LLM Processing</span>
            </div>
          </div>
        </section>

        {/* Grading Architecture */}
        <section className={styles.architectureSection}>
          <h2 className={styles.sectionTitle}>AI-Powered Grading System</h2>
          
          <div className={styles.highlightBox}>
            <p>
              <strong>Oracle Cloud Functions</strong> act as serverless compute units that trigger 
              automatically after student submissions or on scheduled intervals to grade responses 
              using open-source Large Language Models.
            </p>
          </div>

          <div className={styles.timeline}>
            <div className={styles.timelineItem}>
              <span className={styles.stepNumber}>Step 1</span>
              <h3 className={styles.stepTitle}>Student Submits Response</h3>
              <p className={styles.stepDescription}>
                When a student submits their worksheet, the submission data (including answers 
                and metadata) is stored in the Oracle Database with status "submitted".
              </p>
            </div>

            <div className={styles.timelineItem}>
              <span className={styles.stepNumber}>Step 2</span>
              <h3 className={styles.stepTitle}>Cloud Function Trigger</h3>
              <p className={styles.stepDescription}>
                Oracle Cloud Functions are triggered either immediately upon submission or via 
                scheduled CRON jobs. This ensures grading happens automatically without manual intervention.
              </p>
            </div>

            <div className={styles.timelineItem}>
              <span className={styles.stepNumber}>Step 3</span>
              <h3 className={styles.stepTitle}>LLM Processing with Open Frameworks</h3>
              <p className={styles.stepDescription}>
                The cloud function retrieves the submission and passes it to an open-source LLM 
                framework (inspired by architectures like NanoGPT). The model analyzes:
              </p>
              <ul className={styles.featureList}>
                <li>Conceptual understanding of physics principles</li>
                <li>Mathematical accuracy and unit consistency</li>
                <li>Quality of explanation and reasoning</li>
                <li>Completeness of experimental analysis</li>
              </ul>
            </div>

            <div className={styles.timelineItem}>
              <span className={styles.stepNumber}>Step 4</span>
              <h3 className={styles.stepTitle}>Section-Level Feedback Generation</h3>
              <p className={styles.stepDescription}>
                The LLM generates detailed feedback and scores for each section of the worksheet. 
                Results are stored in the <code>submission_sections</code> table with:
              </p>
              <ul className={styles.featureList}>
                <li>Individual section scores and totals</li>
                <li>Constructive comments and suggestions</li>
                <li>Identification of common errors</li>
              </ul>
            </div>

            <div className={styles.timelineItem}>
              <span className={styles.stepNumber}>Step 5</span>
              <h3 className={styles.stepTitle}>Results Available to Student</h3>
              <p className={styles.stepDescription}>
                Once grading is complete, students can view their scores and feedback instantly 
                through the Graviton interface. The submission status is updated to "graded".
              </p>
            </div>
          </div>

          <div className={styles.techStack}>
            <span className={styles.techItem}>Oracle Cloud Functions</span>
            <span className={styles.techItem}>Open LLM Framework</span>
            <span className={styles.techItem}>NanoGPT Architecture</span>
            <span className={styles.techItem}>Autonomous Database Triggers</span>
            <span className={styles.techItem}>Serverless Compute</span>
          </div>
        </section>

        {/* Future Prospects */}
        <section className={styles.architectureSection}>
          <h2 className={styles.sectionTitle}>🚀 Future: Browser-Native AI</h2>
          
          <div className={styles.highlightBox}>
            <p>
              <strong>Next Generation:</strong> Real-time, client-side evaluation using small 
              language models running directly in the browser via WebGPU, enabling instant 
              feedback without server round-trips.
            </p>
          </div>

          <div className={styles.sectionGrid}>
            <div className={styles.featureCard}>
              <div className={styles.iconWrapper}>⚡</div>
              <h3 className={styles.featureTitle}>WebGPU-Accelerated Inference</h3>
              <p className={styles.featureDescription}>
                Leverage the browser's GPU to run lightweight LLMs (1-3B parameters) directly 
                on the student's device for instant feedback as they type.
              </p>
              <div>
                <span className={styles.badgeFuture}>WebGPU API</span>
                <span className={styles.badgeFuture}>WASM</span>
                <span className={styles.badgeFuture}>Quantized Models</span>
              </div>
            </div>

            <div className={styles.featureCard}>
              <div className={styles.iconWrapper}>🎯</div>
              <h3 className={styles.featureTitle}>Live Conceptual Hints</h3>
              <p className={styles.featureDescription}>
                Provide real-time suggestions and hints while students work, helping them 
                identify conceptual errors before submission without revealing answers.
              </p>
              <div>
                <span className={styles.badgeFuture}>Real-time Analysis</span>
                <span className={styles.badgeFuture}>Progressive Hints</span>
              </div>
            </div>

            <div className={styles.featureCard}>
              <div className={styles.iconWrapper}>🔒</div>
              <h3 className={styles.featureTitle}>Privacy-First Design</h3>
              <p className={styles.featureDescription}>
                All preliminary evaluation happens locally on the student's device. Full 
                submissions still sync to the server for official grading, ensuring privacy 
                and reducing latency.
              </p>
              <div>
                <span className={styles.badgeFuture}>Local Processing</span>
                <span className={styles.badgeFuture}>Zero Server Latency</span>
              </div>
            </div>
          </div>

          <div className={styles.codeBlock} data-lang="typescript">
{`// Future WebGPU LLM Integration Example
const model = await loadQuantizedModel('physics-helper-1b');
const feedback = await model.evaluate({
  question: labQuestion,
  studentAnswer: currentAnswer,
  context: labContext
});
// Display instant feedback to student
displayHint(feedback.suggestion);`}
          </div>
        </section>

        {/* Complete Data Flow */}
        <section className={styles.architectureSection}>
          <h2 className={styles.sectionTitle}>Complete Data Flow</h2>
          
          <div className={styles.timeline}>
            <div className={styles.timelineItem}>
              <span className={styles.stepNumber}>Authentication</span>
              <h3 className={styles.stepTitle}>Student Logs In via OCI</h3>
              <p className={styles.stepDescription}>
                User authenticates through Oracle Cloud Identity. Their profile is synced to 
                the database with role and section information based on OCI groups.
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
              <h3 className={styles.stepTitle}>Submit to Oracle Database</h3>
              <p className={styles.stepDescription}>
                Final submission is sent to <code>/api/grade/submit</code>, validated, and stored 
                in the database. Attempt count is incremented and checked against the limit.
              </p>
            </div>

            <div className={styles.timelineItem}>
              <span className={styles.stepNumber}>Grade</span>
              <h3 className={styles.stepTitle}>Automated LLM Grading</h3>
              <p className={styles.stepDescription}>
                Oracle Cloud Functions trigger LLM evaluation, generating scores and feedback 
                for each section. Results are written to <code>submission_sections</code>.
              </p>
            </div>

            <div className={styles.timelineItem}>
              <span className={styles.stepNumber}>Feedback</span>
              <h3 className={styles.stepTitle}>View Results and Iterate</h3>
              <p className={styles.stepDescription}>
                Students access detailed feedback and scores. If attempts remain, they can 
                revise and resubmit based on the feedback provided.
              </p>
            </div>
          </div>
        </section>

        {/* Key Highlights */}
        <section className={styles.architectureSection}>
          <h2 className={styles.sectionTitle}>Key Technical Highlights</h2>
          
          <div className={styles.sectionGrid}>
            <div className={styles.featureCard}>
              <h3 className={styles.featureTitle}>🔄 UPSERT Operations</h3>
              <p className={styles.featureDescription}>
                MERGE statements ensure idempotent submissions. Students can save drafts multiple 
                times, but attempt count only increments on official submissions.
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
              <h3 className={styles.featureTitle}>🔗 Connection Pool Management</h3>
              <p className={styles.featureDescription}>
                Efficient Oracle DB connection pooling with lazy initialization and automatic 
                cleanup prevents resource exhaustion in serverless environments.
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
              <h3 className={styles.featureTitle}>🔐 Row-Level Security (Future)</h3>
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
            <span className={styles.techItem}>Next.js 14</span>
            <span className={styles.techItem}>React 18</span>
            <span className={styles.techItem}>TypeScript</span>
            <span className={styles.techItem}>Oracle Autonomous Database</span>
            <span className={styles.techItem}>Oracle Cloud Identity</span>
            <span className={styles.techItem}>Oracle Cloud Functions</span>
            <span className={styles.techItem}>NextAuth.js</span>
            <span className={styles.techItem}>OAuth 2.0 / OIDC</span>
            <span className={styles.techItem}>Node-oracledb</span>
            <span className={styles.techItem}>CSS Modules</span>
            <span className={styles.techItem}>Open LLM</span>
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
