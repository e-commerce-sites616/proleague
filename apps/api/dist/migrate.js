import 'dotenv/config';
import { readdir, readFile } from 'node:fs/promises';
import { pool } from './db.js';
try {
    const files = (await readdir(new URL('../migrations/', import.meta.url))).filter(x => /^\d+_.+\.sql$/.test(x)).sort();
    for (const file of files) {
        await pool.query(await readFile(new URL(`../migrations/${file}`, import.meta.url), 'utf8'));
        console.log(`Applied ${file}`);
    }
}
finally {
    await pool.end();
}
