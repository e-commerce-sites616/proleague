import pg from 'pg';
const { Pool } = pg;
if (!process.env.DATABASE_URL)
    throw new Error('DATABASE_URL is required; configure a dedicated league database.');
export const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.PGSSL === 'disable' ? false : { rejectUnauthorized: false }, max: Number(process.env.PG_POOL_SIZE ?? 10) });
