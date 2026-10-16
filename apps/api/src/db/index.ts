import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import * as schema from './schema.js';
import { existsSync, mkdirSync } from 'fs';
import { dirname } from 'path';

// Database file path
const dbPath = process.env.DATABASE_URL || 'file:./data/frank_med.db';

// Ensure data directory exists
const filePath = dbPath.replace('file:', '');
const dbDir = dirname(filePath);
if (!existsSync(dbDir)) {
  mkdirSync(dbDir, { recursive: true });
}

// Create LibSQL client
const client = createClient({
  url: dbPath,
});

// Create Drizzle instance
export const db = drizzle(client, { schema });

export { schema };
export default db;
