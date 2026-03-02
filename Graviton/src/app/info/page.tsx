'use client';
import Link from 'next/link';
import Footer from '@/components/Footer';

export default function InfoPage() {
  return (
    <div style={{ maxWidth: '800px', margin: '0 auto', padding: '4rem 1rem' }}>
      <Link href="/" style={{ color: 'var(--text-muted)', marginBottom: '2rem', display: 'inline-block' }}>
        ← Back to Home
      </Link>
      
      <h1 style={{ fontSize: '2.5rem', marginBottom: '1.5rem', color: 'var(--primary)' }}>About Graviton</h1>
      
      <div style={{ 
        background: 'var(--surface)', 
        padding: '2rem', 
        borderRadius: '12px', 
        border: '1px solid var(--border)',
        lineHeight: '1.6'
      }}>
        <p style={{ marginBottom: '1rem', color: 'var(--text-main)' }}>
          <strong>Graviton</strong> is a next-generation platform designed to modernize physics laboratory submissions. 
          Moving away from traditional paper-based or static PDF worksheets, Graviton offers a dynamic, interactive 
          environment for students to perform analysis, record data, and submit their work.
        </p>
        
        <p style={{ marginBottom: '1rem', color: 'var(--text-main)' }}>
          <strong>Key Features:</strong>
        </p>
        <ul style={{ paddingLeft: '1.5rem', marginBottom: '2rem', color: 'var(--text-muted)' }}>
          <li style={{ marginBottom: '0.5rem' }}>Real-time data synchronization for group work</li>
          <li style={{ marginBottom: '0.5rem' }}>Integrated mathematical tools and equation editing</li>
          <li style={{ marginBottom: '0.5rem' }}>Instant feedback and streamlined grading for TAs</li>
          <li style={{ marginBottom: '0.5rem' }}>Modern, accessible interface with Dark/Light mode support</li>
        </ul>

        <hr style={{ borderColor: 'var(--border)', margin: '2rem 0' }} />
        
        <h3 style={{ marginBottom: '1rem', color: 'var(--text-main)' }}>Developer Contact</h3>
        <p style={{ color: 'var(--text-muted)' }}>
          This project relies on continuous feedback to improve. If you encounter bugs, have feature requests, 
          or general inquiries, please reach out to the lead developer:
        </p>
        <p style={{ marginTop: '1rem', color: 'var(--text-main)' }}>
          <strong>Subhajit Roy</strong><br/>
          <a href="mailto:sroy85@asu.edu" style={{ color: 'var(--primary)' }}>sroy85@asu.edu</a>
        </p>
      </div>
      
      <Footer />
    </div>
  );
}
