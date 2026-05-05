import Footer from '@/components/Footer';
import styles from './page.module.css';

const roleSummaries = [
  {
    title: 'Student workspace',
    description: 'Students complete structured worksheet fields, save progress, and submit lab work from one place.',
  },
  {
    title: 'TA review',
    description: 'Teaching assistants review section submissions, open grading pages, and return comments or scores.',
  },
  {
    title: 'Instructor authoring',
    description: 'Instructors manage lab drafts, worksheet structure, rubric configuration, publishing, and history.',
  },
];

const stages = [
  {
    label: '01',
    title: 'Sign in and route by role',
    description: 'The app sends students, teaching assistants, and instructors to the workspace that matches their account.',
  },
  {
    label: '02',
    title: 'Complete the worksheet',
    description: 'Students enter responses in text fields, tables, and whiteboards while progress is kept available for later review.',
  },
  {
    label: '03',
    title: 'Review and grade',
    description: 'Teaching assistants and instructors open submissions, score attempts, and write feedback from the review pages.',
  },
  {
    label: '04',
    title: 'Update labs when needed',
    description: 'The authoring area is used to edit worksheet drafts, inspect history, preview changes, and publish updates.',
  },
];

const guideNotes = [
  'Used by Arizona State University PHY 113 course staff and students',
  'Designed for worksheets, submissions, grading, and lab authoring',
  'Not a public marketing site or student recruitment page',
];

export default function HowItWorksPage() {
  return (
    <div className={styles.page}>
      <section className={styles.hero}>
        <div className={styles.heroCopy}>
          <span className={styles.eyebrow}>Guide</span>
          <h1>How the PHY 113 lab workflow is organized.</h1>
          <p>
            This page summarizes how students, teaching assistants, and instructors move through the same tool from lab completion to grading
            and authoring.
          </p>
        </div>

        <div className={styles.summaryCard}>
          <span className={styles.cardLabel}>Quick notes</span>
          <ul className={styles.integrationList}>
            {guideNotes.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.sectionHeading}>
          <span className={styles.eyebrow}>Roles</span>
          <h2>Each workspace is kept focused on the work for that role.</h2>
        </div>
        <div className={styles.pillarGrid}>
          {roleSummaries.map((role) => (
            <article key={role.title} className={styles.pillarCard}>
              <h3>{role.title}</h3>
              <p>{role.description}</p>
            </article>
          ))}
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.sectionHeading}>
          <span className={styles.eyebrow}>Sequence</span>
          <h2>From sign-in to publishing, the steps stay straightforward.</h2>
        </div>

        <div className={styles.stageList}>
          {stages.map((stage) => (
            <article key={stage.label} className={styles.stageCard}>
              <span className={styles.stageLabel}>{stage.label}</span>
              <div>
                <h3>{stage.title}</h3>
                <p>{stage.description}</p>
              </div>
            </article>
          ))}
        </div>
      </section>

      <Footer />
    </div>
  );
}
