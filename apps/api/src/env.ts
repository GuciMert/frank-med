// Loads apps/api/.env into process.env before anything else reads it.
// Import this first in every entry point (server, migrate, seed).
import { existsSync, readFileSync } from 'fs';

const envPath = new URL('../.env', import.meta.url);

if (existsSync(envPath)) {
  for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!match) continue;
    const [, key, rawValue] = match;
    if (process.env[key] !== undefined) continue; // real environment wins
    process.env[key] = rawValue.replace(/^(['"])(.*)\1$/, '$2');
  }
}
