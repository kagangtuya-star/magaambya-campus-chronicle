import { getDbHandle, ensureSchemaInitialized } from './index';

function main() {
  const { sqlite, dbPath } = getDbHandle();
  ensureSchemaInitialized(sqlite);
  console.log(`SQLite schema initialized & verified at: ${dbPath}`);
}

main();
