/**
 * Script to seed labs into the database
 * Reads lab definitions from store.ts and creates them in the database
 */

const { createClient } = require('@libsql/client');
require('dotenv').config();

const labs = [
  {
    id: 'lab-01',
    title: 'Lab 1: Measurements of a Table',
    structure: JSON.stringify({
      sections: [
        { id: 'intro', type: 'text', label: 'Introduction' },
        { id: 'measurements', type: 'table', label: 'Measurements' },
        { id: 'analysis', type: 'text', label: 'Analysis' }
      ]
    })
  },
  {
    id: 'lab-02',
    title: 'Lab 2: Linear Motion',
    structure: JSON.stringify({
      sections: [
        { id: 'intro', type: 'text', label: 'Introduction' },
        { id: 'data', type: 'table', label: 'Data Collection' },
        { id: 'calculations', type: 'text', label: 'Calculations' }
      ]
    })
  }
];

async function seedLabs() {
  console.log('🌱 Seeding Labs to Database');
  console.log('============================\n');

  const db = createClient({
    url: process.env.TURSO_DATABASE_URL || 'file:local-dev.db',
    authToken: process.env.TURSO_AUTH_TOKEN
  });

  try {
    for (const lab of labs) {
      // Check if lab exists
      const existing = await db.execute({
        sql: 'SELECT id FROM labs WHERE id = ?',
        args: [lab.id]
      });

      if (existing.rows.length > 0) {
        console.log(`⏭️  Lab ${lab.id} already exists, skipping`);
      } else {
        await db.execute({
          sql: `INSERT INTO labs (id, title, structure) VALUES (?, ?, ?)`,
          args: [lab.id, lab.title, lab.structure]
        });
        console.log(`✅ Created lab: ${lab.title}`);
      }
    }

    console.log('\n✨ Lab seeding complete!\n');

    // Verify
    const result = await db.execute('SELECT id, title FROM labs');
    console.log(`📚 Total labs in database: ${result.rows.length}`);
    result.rows.forEach(lab => console.log(`   - ${lab.id}: ${lab.title}`));

  } catch (error) {
    console.error('❌ Error seeding labs:', error);
    process.exit(1);
  } finally {
    db.close();
  }
}

if (require.main === module) {
  seedLabs();
}

module.exports = { seedLabs };
