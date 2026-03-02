'use client';

import React from 'react';
import styles from './MathToolbar.module.css';

interface MathToolbarProps {
  onInsert: (symbol: string) => void;
}

const SYMBOL_GROUPS = [
  {
    name: 'Greek',
    symbols: ['Δ', 'δ', 'θ', 'λ', 'μ', 'π', 'ρ', 'σ', 'ω', 'Ω']
  },
  {
    name: 'Operators',
    symbols: ['±', '≈', '≠', '√', '×', '÷', '·', '°']
  },
  {
    name: 'Sup/Sub',
    symbols: ['²', '³', '₀', '₁', '₂']
  }
];

export function MathToolbar({ onInsert }: MathToolbarProps) {
  return (
    <div className={styles.toolbar}>
      {SYMBOL_GROUPS.map(group => (
        <div key={group.name} className={styles.group}>
          <span className={styles.groupLabel}>{group.name}</span>
          <div className={styles.buttons}>
            {group.symbols.map(symbol => (
              <button
                key={symbol}
                type="button"
                className={styles.symbolBtn}
                onClick={(e) => {
                  e.preventDefault(); // Prevent losing focus
                  onInsert(symbol);
                }}
                title={`Insert ${symbol}`}
              >
                {symbol}
              </button>
            ))}
          </div>
        </div>
      ))}
      <div className={styles.hint}>
        Tip: Type <code>\delta</code> for δ, <code>^2</code> for ², etc.
      </div>
    </div>
  );
}
