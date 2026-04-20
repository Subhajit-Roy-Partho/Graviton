#!/usr/bin/env node

const { spawnSync } = require('node:child_process');
const path = require('node:path');

const target = path.join(__dirname, 'import-lab-01-submissions.js');
const result = spawnSync(process.execPath, [target, ...process.argv.slice(2)], {
  stdio: 'inherit',
});

process.exit(result.status ?? 1);
