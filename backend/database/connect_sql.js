const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

// Keep verifier queue database in backend/.sql/ for persistence.
const dbFolder = path.join(__dirname, '..', '.sql');
const filePath = path.join(dbFolder, 'verifier_queue.db');

if (!fs.existsSync(dbFolder)) {
    fs.mkdirSync(dbFolder, { recursive: true });
}

const sqldb = new Database(filePath);
sqldb.pragma('journal_mode = WAL');
sqldb.pragma('foreign_keys = ON');

module.exports = sqldb;
