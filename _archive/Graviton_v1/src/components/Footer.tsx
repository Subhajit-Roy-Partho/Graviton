'use client';
import Link from 'next/link';

export default function Footer() {
  return (
    <footer style={{
      textAlign: 'center',
      padding: '2rem',
      borderTop: '1px solid var(--border)',
      marginTop: 'auto',
      color: 'var(--text-muted)',
      fontSize: '0.9rem'
    }}>
      <p style={{ marginBottom: '0.5rem' }}>
        <strong>Graviton Project</strong> • Developed by Subhajit Roy
      </p>
      <p>
        For feedback or queries: <a href="mailto:sroy85@asu.edu" style={{ color: 'var(--primary)', textDecoration: 'underline' }}>sroy85@asu.edu</a>
      </p>
      <div style={{ marginTop: '1rem' }}>
        <Link href="/info" style={{ color: 'var(--text-main)', fontSize: '0.85rem' }}>
          About Project info
        </Link>
      </div>
    </footer>
  );
}
