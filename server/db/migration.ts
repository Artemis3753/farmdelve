import pool from './pool.js';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

await pool.query (`
    CREATE TABLE IF NOT EXISTS fd_migration (
        filename    TEXT PRIMARY KEY,
        applied_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    )
`);

const migDir = path.join(import.meta.dirname, '../../db-mig');

async function getSqlNameToMigrate(): Promise<string[]> {
    const all = await readdir(migDir);
    const sqlFiles = all.filter((name) => name.endsWith('.sql')).sort();

    const result = await pool.query('SELECT filename FROM fd_migration');
    const seenSql = result.rows.map((row) => row.filename);

    return sqlFiles.filter((filename) => !seenSql.includes(filename));
}

async function applyMigrate(filename: string): Promise<void> {
    const text = await readFile(path.join(migDir, filename), 'utf8');

    // A transaction belongs to one connection, and pool.query may use a different one each call.
    const client = await pool.connect();

    try {
        await client.query('BEGIN');
        await client.query(text);
        await client.query('INSERT INTO fd_migration (filename) VALUES ($1)', [filename]);
        await client.query('COMMIT');
    } catch (err) {
        await client.query('ROLLBACK');
        throw err;
    } finally {
        client.release();
    }
    console.log('applied', filename);
}

const todo = await getSqlNameToMigrate();
for (const name of todo){
    await applyMigrate(name);
}
await pool.end();