// Makes a safe copy of the database (works while the server is running). Run:  npm run backup
const path = require('path'), fs = require('fs'), { DatabaseSync } = require('node:sqlite'), { backupTo, stamp } = require('../src/database/db');
const file = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'mindscope.db');
if (!fs.existsSync(file)) { console.error(`No database found at ${file}`); process.exit(1); }
const db = new DatabaseSync(file);
console.log('Backup written to', backupTo(db, path.join(path.dirname(file), 'backups', `manual-${stamp()}.db`))); db.close();
