import Link from 'next/link';
import Footer from '@/components/Footer';
import styles from './info.module.css';

const facts = [
  'Arizona State University PHY 113 lab sections',
  'Students, teaching assistants, and instructors',
  'Worksheets, submission tracking, grading, and lab authoring',
];

export default function InfoPage() {
  return (
    <div className={styles.page}>
      <section className={styles.hero}>
        <div className={styles.heroCopy}>
          <Link href="/" className={styles.backLink}>
            Back to home
          </Link>
          <span className={styles.eyebrow}>Project</span>
          <h1>Internal tool for ASU physics labs.</h1>
          <p>
            Graviton is used for course operations inside Arizona State University physics labs. It is meant to help students complete lab
            worksheets and help course staff review, grade, and update those labs.
          </p>
        </div>

        <aside className={styles.factCard}>
          <span className={styles.cardLabel}>Used for</span>
          <ul>
            {facts.map((fact) => (
              <li key={fact}>{fact}</li>
            ))}
          </ul>
        </aside>
      </section>

      <section className={styles.contentGrid}>
        <article className={styles.contentCard}>
          <span className={styles.cardLabel}>Scope</span>
          <h2>What this system is for</h2>
          <p>
            This system is for lab worksheets, submissions, grading, and lab maintenance. It is not a public-facing product site and it does
            not need customer-facing marketing language. The focus is course utility and clarity.
          </p>
        </article>

        <article className={styles.contentCard}>
          <span className={styles.cardLabel}>Credits</span>
          <h2>Development credits</h2>
          <p>
            Current project ownership, implementation work, and extension credits are listed here.
          </p>
          <div className={styles.contactBlock}>
            <strong>Developed by Subhajit Roy</strong>
            <span>Extended by Reuben Roy</span>
            <a href="mailto:sroy85@asu.edu">sroy85@asu.edu</a>
            <span>Arizona State University</span>
          </div>
        </article>
      </section>

      <Footer />
    </div>
  );
}
