import '../env.js';
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { migrate } from 'drizzle-orm/libsql/migrator';
import { existsSync, mkdirSync } from 'fs';
import { dirname } from 'path';

const dbPath = process.env.DATABASE_URL || 'file:./data/frank_med.db';

// Ensure data directory exists
const filePath = dbPath.replace('file:', '');
const dbDir = dirname(filePath);
if (!existsSync(dbDir)) {
  mkdirSync(dbDir, { recursive: true });
}

const client = createClient({ url: dbPath });
const db = drizzle(client);

console.log('Running migrations...');

await migrate(db, { migrationsFolder: './drizzle' });

console.log('Migrations completed successfully!');

client.close();
