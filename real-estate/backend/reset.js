const fs = require('fs');
const path = require('path');

const dataDir = path.join(__dirname, '..', 'data');
for (const name of ['ihpms.db', 'ihpms.db-wal', 'ihpms.db-shm']) {
  fs.rmSync(path.join(dataDir, name), { force: true });
}
require('./db');
console.log('Demo database rebuilt. Password for every sample account: Haven2026!');
